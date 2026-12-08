import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import webpush from 'npm:web-push@3.6.7';

const supabaseUrl = Deno.env.get('SUPABASE_URL') as string;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string;
const cleanSecret = (val?: string) => (val || '').trim().replace(/^["']|["']$/g, '');
const vapidPublicKey = cleanSecret(Deno.env.get('VAPID_PUBLIC_KEY'));
const vapidPrivateKey = cleanSecret(Deno.env.get('VAPID_PRIVATE_KEY'));
const vapidSubject = cleanSecret(Deno.env.get('VAPID_SUBJECT')) || 'mailto:contato@yahhope.com';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type PushSegment = 'all' | 'supporters' | 'sponsors';

interface SendPushRequest {
  action?: 'send' | 'stats' | 'process_scheduled';
  title?: string;
  body?: string;
  url?: string;
  icon?: string;
  image?: string;
  tag?: string;
  userIds?: string[];
  broadcast?: boolean;
  segment?: PushSegment;
  childId?: string;
}

async function resolveTargetUserIds(
  segment?: PushSegment,
  childId?: string
): Promise<string[] | null> {
  if (childId) {
    const { data: spRows } = await supabase
      .from('sponsorships')
      .select('sponsor_id')
      .eq('child_id', childId)
      .in('status', ['active', 'ACTIVE']);

    const ids = Array.from(
      new Set((spRows || []).map((r) => r.sponsor_id).filter(Boolean))
    ) as string[];
    return ids;
  }

  if (segment === 'sponsors') {
    const { data: spRows } = await supabase
      .from('sponsorships')
      .select('sponsor_id')
      .in('status', ['active', 'ACTIVE']);

    const ids = Array.from(
      new Set((spRows || []).map((r) => r.sponsor_id).filter(Boolean))
    ) as string[];
    return ids;
  }

  if (segment === 'supporters') {
    const { data: userRows } = await supabase
      .from('users')
      .select('id, role')
      .in('role', ['SPONSOR', 'SUPPORTER', 'DONOR']);

    const ids = Array.from(
      new Set((userRows || []).map((r) => r.id).filter(Boolean))
    ) as string[];
    return ids;
  }

  // 'all' or broadcast
  return null;
}

async function deliverWebPush(params: {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  image?: string;
  tag?: string;
  targetUserIds: string[] | null;
}) {
  const {
    title,
    body,
    url = '/portal/dashboard',
    icon = '/icon-192.png',
    image,
    tag = 'yah-hope-notification',
    targetUserIds,
  } = params;

  let query = supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, user_id');

  if (targetUserIds !== null) {
    if (targetUserIds.length === 0) {
      return { total: 0, sent: 0, failed: 0, removed: 0 };
    }
    query = query.in('user_id', targetUserIds);
  }

  const { data: subscriptions, error: fetchError } = await query;
  if (fetchError) {
    throw new Error(`Erro ao buscar inscrições: ${fetchError.message}`);
  }

  if (!subscriptions || subscriptions.length === 0) {
    return { total: 0, sent: 0, failed: 0, removed: 0 };
  }

  const pushPayload = JSON.stringify({
    title,
    body,
    url,
    icon,
    badge: '/icon-192.png',
    tag,
    ...(image ? { image } : {}),
  });

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          pushPayload
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        } else {
          console.warn('Falha ao enviar Web Push para endpoint:', sub.endpoint, err);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return {
    total: subscriptions.length,
    sent,
    failed,
    removed: expiredIds.length,
  };
}

function ensureVapidConfigured(): string | null {
  if (!vapidPublicKey || !vapidPrivateKey) {
    return 'VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY não estão configuradas nas secrets do Supabase.';
  }
  try {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    return null;
  } catch (vapidErr: unknown) {
    const vapidMsg = vapidErr instanceof Error ? vapidErr.message : String(vapidErr);
    return `Chaves VAPID inválidas no Supabase Secrets: ${vapidMsg}`;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const payload: SendPushRequest = await req.json();

    // Validate caller authorization
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const isServiceRole = Boolean(token && token === supabaseServiceKey);

    let callerId: string | null = null;
    let isStaff = false;

    if (!isServiceRole && token) {
      const { data: userData } = await supabase.auth.getUser(token);
      if (userData?.user) {
        callerId = userData.user.id;
        const appRole = String(userData.user.app_metadata?.role || '').toUpperCase();
        const { data: dbUser } = await supabase
          .from('users')
          .select('role')
          .eq('id', callerId)
          .maybeSingle();
        const dbRole = String(dbUser?.role || '').toUpperCase();
        isStaff = ['ADMIN', 'USER', 'STAFF', 'COORDINATOR'].includes(appRole) ||
          ['ADMIN', 'USER', 'STAFF', 'COORDINATOR'].includes(dbRole);
      }
    }

    if (!isServiceRole && !callerId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Não autorizado.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    // Stats action for Admin panel
    if (payload.action === 'stats') {
      if (!isServiceRole && !isStaff) {
        return new Response(
          JSON.stringify({ success: false, error: 'Acesso restrito à equipe.' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
        );
      }

      const { data: allSubs, error: statsError } = await supabase
        .from('push_subscriptions')
        .select('id, user_id, platform, updated_at');

      if (statsError) {
        throw new Error(`Erro ao consultar estatísticas: ${statsError.message}`);
      }

      const rows = allSubs || [];
      const byPlatform = {
        ios: rows.filter((r) => r.platform === 'ios-pwa').length,
        android: rows.filter((r) => r.platform === 'android-pwa').length,
        web: rows.filter((r) => r.platform !== 'ios-pwa' && r.platform !== 'android-pwa').length,
      };
      const uniqueUsers = new Set(rows.map((r) => r.user_id).filter(Boolean)).size;

      return new Response(
        JSON.stringify({
          success: true,
          totalDevices: rows.length,
          uniqueUsers,
          byPlatform,
          vapidConfigured: Boolean(vapidPublicKey && vapidPrivateKey),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    // Process due scheduled notifications
    if (payload.action === 'process_scheduled') {
      if (!isServiceRole && !isStaff) {
        return new Response(
          JSON.stringify({ success: false, error: 'Acesso restrito à equipe.' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
        );
      }

      const vapidErr = ensureVapidConfigured();
      if (vapidErr) {
        return new Response(
          JSON.stringify({ success: false, error: vapidErr }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }

      const nowIso = new Date().toISOString();
      const { data: dueItems, error: dueErr } = await supabase
        .from('scheduled_push_notifications')
        .select('*')
        .eq('status', 'pending')
        .lte('scheduled_for', nowIso)
        .order('scheduled_for', { ascending: true })
        .limit(25);

      if (dueErr) {
        throw new Error(`Erro ao buscar notificações agendadas: ${dueErr.message}`);
      }

      let processed = 0;
      let totalSent = 0;

      for (const item of dueItems || []) {
        try {
          let targetUserIds: string[] | null = null;
          if (item.target_mode === 'user' && item.target_user_id) {
            targetUserIds = [item.target_user_id];
          } else if (item.target_mode === 'child' && item.child_id) {
            targetUserIds = await resolveTargetUserIds(undefined, item.child_id);
          } else if (item.target_mode === 'sponsors' || item.target_mode === 'supporters') {
            targetUserIds = await resolveTargetUserIds(item.target_mode);
          }

          const result = await deliverWebPush({
            title: item.title,
            body: item.body,
            url: item.url || '/portal/dashboard',
            image: item.image || undefined,
            tag: `scheduled-${item.id}`,
            targetUserIds,
          });

          await supabase
            .from('scheduled_push_notifications')
            .update({
              status: 'sent',
              sent_at: new Date().toISOString(),
              sent_count: result.sent,
              failed_count: result.failed,
              error_message: null,
            })
            .eq('id', item.id);

          processed += 1;
          totalSent += result.sent;
        } catch (itemErr: unknown) {
          const errMsg = itemErr instanceof Error ? itemErr.message : String(itemErr);
          await supabase
            .from('scheduled_push_notifications')
            .update({
              status: 'failed',
              error_message: errMsg,
            })
            .eq('id', item.id);
        }
      }

      return new Response(
        JSON.stringify({ success: true, processed, sent: totalSent }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    // Immediate send
    const vapidErr = ensureVapidConfigured();
    if (vapidErr) {
      return new Response(
        JSON.stringify({ success: false, error: vapidErr }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    const {
      title,
      body,
      url = '/portal/dashboard',
      icon = '/icon-192.png',
      image,
      tag = 'yah-hope-notification',
      userIds,
      broadcast = false,
      segment,
      childId,
    } = payload;

    if (!title || !body) {
      return new Response(
        JSON.stringify({ success: false, error: 'Campos title e body são obrigatórios.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    let targetUserIds: string[] | null = Array.isArray(userIds) && userIds.length > 0 ? userIds : null;
    let allowBroadcast = broadcast || segment === 'all';

    // Non-staff users can only trigger a test notification to themselves
    if (!isServiceRole && !isStaff) {
      targetUserIds = callerId ? [callerId] : [];
      allowBroadcast = false;
    } else if (!targetUserIds && (childId || (segment && segment !== 'all'))) {
      targetUserIds = await resolveTargetUserIds(segment, childId);
      allowBroadcast = false;
    }

    if (targetUserIds === null && !allowBroadcast) {
      return new Response(
        JSON.stringify({ success: false, error: 'Informe userIds, segment, childId ou broadcast: true.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    const result = await deliverWebPush({
      title,
      body,
      url,
      icon,
      image,
      tag,
      targetUserIds,
    });

    return new Response(
      JSON.stringify({
        success: true,
        ...result,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro interno ao enviar push.';
    return new Response(
      JSON.stringify({ success: false, error: message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  }
});