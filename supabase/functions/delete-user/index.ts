import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'

const supabaseUrl = Deno.env.get('SUPABASE_URL') as string
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string

const supabase = createClient(supabaseUrl, supabaseServiceKey)

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Token de autenticação não fornecido.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      })
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    const { data: { user: caller }, error: callerError } = await supabase.auth.getUser(token)

    if (callerError || !caller) {
      return new Response(JSON.stringify({ error: 'Sessão inválida ou expirada.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      })
    }

    const body = await req.json().catch(() => ({}))
    const targetId = body?.id || caller.id

    if (!targetId) {
      throw new Error("ID do usuário é obrigatório")
    }

    // Verifica se é auto-exclusão ou se o solicitante é ADMIN
    if (caller.id !== targetId) {
      const { data: callerProfile } = await supabase
        .from('users')
        .select('role')
        .eq('id', caller.id)
        .maybeSingle()

      const isAdmin = String(callerProfile?.role || '').toUpperCase() === 'ADMIN'
      if (!isAdmin) {
        return new Response(JSON.stringify({ error: 'Sem permissão para excluir outro usuário.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 403,
        })
      }
    }

    // 0. Tentar remover avatares do usuário no Storage (melhor esforço)
    try {
      const { data: files } = await supabase.storage.from('avatars').list('user-avatars', {
        search: `avatar-${targetId}-`,
      })
      if (files && files.length > 0) {
        const paths = files.map((f) => `user-avatars/${f.name}`)
        await supabase.storage.from('avatars').remove(paths)
      }
    } catch (storageErr) {
      console.warn('Aviso ao limpar avatares do usuário:', storageErr)
    }

    // 1. Deletar de public.users primeiro (ou após auth; aqui garantimos remoção do registro)
    const { error: dbError } = await supabase.from('users').delete().eq('id', targetId)

    if (dbError) {
      throw new Error(`Erro ao deletar de public.users: ${dbError.message}`)
    }

    // 2. Deletar do auth.users (ignora se já não existir no Auth)
    const { error: authError } = await supabase.auth.admin.deleteUser(targetId)

    if (authError && !authError.message?.toLowerCase().includes('not found')) {
      console.warn(`Aviso ao deletar do Auth: ${authError.message}`)
    }

    return new Response(JSON.stringify({ success: true, message: 'Conta excluída com sucesso.' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error: any) {
    console.error('Error deleting user:', error)
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
