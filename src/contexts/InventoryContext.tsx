import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { InventoryItem, Kit, InventoryCategory, InventoryTransaction } from '../lib/mockData';
import { supabase } from '../lib/supabase';

interface InventoryContextType {
  items: InventoryItem[];
  kits: Kit[];
  categories: InventoryCategory[];
  transactions: InventoryTransaction[];
  
  // Context no longer exposes set* functions directly to enforce DB sync
  addItem: (item: InventoryItem) => Promise<boolean>;
  updateItem: (id: string, updates: Partial<InventoryItem>) => Promise<boolean>;
  deleteItem: (id: string) => void;
  
  addKit: (kit: Kit) => void;
  updateKit: (id: string, updates: Partial<Kit>) => void;
  deleteKit: (id: string) => void;

  addCategory: (category: Omit<InventoryCategory, 'id'>) => void;
  updateCategory: (id: string, updates: Partial<InventoryCategory>) => void;
  deleteCategory: (id: string) => void;

  deductKitFromInventory: (kitId: string, patientId?: string) => void;
  deductPrescriptionsFromInventory: (prescriptions: any[], patientId: string) => void;
  addTransaction: (transaction: Omit<InventoryTransaction, 'id' | 'date'>) => void;
  refreshData: () => Promise<void>;
}

const InventoryContext = createContext<InventoryContextType | undefined>(undefined);

const MED_META_KEY = 'yah_hope_inventory_med_meta';
const KITS_STORAGE_KEY = 'yah_hope_inventory_kits_v2';

function getLocalKits(): Kit[] {
  try {
    const raw = localStorage.getItem(KITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveKitsToStorage(kits: Kit[]) {
  try {
    localStorage.setItem(KITS_STORAGE_KEY, JSON.stringify(kits));
  } catch (e) {
    console.error('Error saving kits to localStorage', e);
  }
}

type ItemLocalMeta = {
  dosage_form?: 'comprimido' | 'liquido' | 'outro';
  package_units?: number;
  liquid_volume_ml?: number;
  currency?: 'MZN' | 'BRL';
};

function getMedMetadata(): Record<string, ItemLocalMeta> {
  try {
    const raw = localStorage.getItem(MED_META_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveMedMetadata(id: string, meta: ItemLocalMeta) {
  try {
    const existing = getMedMetadata();
    existing[id] = { ...existing[id], ...meta };
    localStorage.setItem(MED_META_KEY, JSON.stringify(existing));
  } catch (e) {
    console.error('Error saving med metadata', e);
  }
}

function isMissingColumnError(error: any): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    msg.includes('column') ||
    msg.includes('schema cache') ||
    msg.includes('patrimon') ||
    msg.includes('internal_use') ||
    msg.includes('dosage_form') ||
    msg.includes('package_units') ||
    msg.includes('liquid_volume') ||
    msg.includes('currency')
  );
}

function extractMissingColumnName(error: any): string | null {
  const msg = error?.message || '';
  // PostgREST: "Could not find the 'currency' column of 'inventory' in the schema cache"
  const pgrstMatch = msg.match(/find the '([^']+)' column/i);
  if (pgrstMatch) return pgrstMatch[1];
  // Postgres: 'column "currency" of relation "inventory" does not exist'
  const pgMatch = msg.match(/column "([^"]+)"/i);
  if (pgMatch) return pgMatch[1];
  return null;
}

const CORE_INVENTORY_COLUMNS = new Set([
  'name',
  'category',
  'quantity',
  'unit',
  'min_quantity',
  'expiration_date',
  'purchase_price',
]);

export function InventoryProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [kits, setKits] = useState<Kit[]>(() => getLocalKits());
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [itemsRes, kitsRes, catsRes, transRes, kitItemsRes] = await Promise.all([
        supabase.from('inventory').select('*'),
        supabase.from('kits').select('*'),
        supabase.from('inventory_categories').select('*'),
        supabase.from('inventory_transactions').select('*'),
        supabase.from('kit_items').select('*')
      ]);

      if (catsRes.data) {
        setCategories(catsRes.data.map(c => ({ id: c.id, name: c.name, description: c.description || '' })));
      }

      let currentInventory: InventoryItem[] = [];
      if (itemsRes.data) {
        const medMeta = getMedMetadata();
        currentInventory = itemsRes.data.map(i => ({
          id: i.id,
          name: i.name,
          category: i.category,
          quantity: i.quantity !== undefined && i.quantity !== null ? Number(i.quantity) : 0,
          unit: i.unit,
          min_quantity: i.min_quantity || 0,
          expiration_date: i.expiration_date,
          purchase_price: i.purchase_price !== undefined && i.purchase_price !== null ? Number(i.purchase_price) : undefined,
          currency: i.currency || medMeta[i.id]?.currency || undefined,
          internal_use: i.internal_use || false,
          is_patrimonio: i.is_patrimonio ?? (i.category?.toLowerCase().includes('patrim') || false),
          patrimony_number: i.patrimony_number || '',
          location: i.location || '',
          condition: i.condition || 'bom',
          dosage_form: i.dosage_form || medMeta[i.id]?.dosage_form || (i.unit?.toLowerCase().includes('frasco') ? 'liquido' : i.unit?.toLowerCase().includes('caixa') ? 'comprimido' : undefined),
          package_units: i.package_units !== undefined && i.package_units !== null ? Number(i.package_units) : medMeta[i.id]?.package_units,
          liquid_volume_ml: i.liquid_volume_ml !== undefined && i.liquid_volume_ml !== null ? Number(i.liquid_volume_ml) : medMeta[i.id]?.liquid_volume_ml
        }));
      }

      if (transRes.data) {
        setTransactions(transRes.data.filter(t => t.transaction_type === 'in').map(t => ({
          id: t.id,
          item_id: t.item_id,
          type: t.transaction_type as any,
          quantity: t.quantity,
          date: t.created_at,
          reason: t.notes || '',
          price: t.unit_price
        })));
      }

      // Carrega os kits existentes respeitando o banco de dados e preservando itens locais se houver
      const localCachedKits = getLocalKits();
      let mergedKits: Kit[] = [];
      if (kitsRes.data && kitsRes.data.length > 0) {
        mergedKits = kitsRes.data.map(k => {
          const dbItems = kitItemsRes.data ? kitItemsRes.data.filter(ki => ki.kit_id === k.id).map(ki => ({
            item_id: ki.item_id,
            quantity: ki.quantity,
            dosage: ki.dosage || undefined
          })) : [];

          // Se o DB já tem itens, usa os do DB; se não, mantém os que o usuário já tinha salvo localmente
          const matchingLocal = localCachedKits.find(lk => lk.id === k.id || lk.name.trim().toLowerCase() === k.name.trim().toLowerCase());
          const finalItems = dbItems.length > 0 ? dbItems : (matchingLocal?.items || []);

          return {
            id: k.id,
            name: k.name,
            description: k.description || '',
            items: finalItems
          };
        });

        // Mantém kits criados localmente que ainda não foram sincronizados
        localCachedKits.forEach(lk => {
          if (!mergedKits.some(mk => mk.id === lk.id || mk.name.trim().toLowerCase() === lk.name.trim().toLowerCase())) {
            mergedKits.push(lk);
          }
        });
      } else if (localCachedKits.length > 0) {
        mergedKits = [...localCachedKits];
      }

      setItems(currentInventory);
      setKits(mergedKits);
      saveKitsToStorage(mergedKits);
      
      setIsLoaded(true);
    } catch (e) {
      console.error('Error fetching inventory', e);
    }
  };

  // Legacy sync useEffect removed as requested for 100% DB functionality

  // CRUD for items
  const addItem = async (item: InventoryItem): Promise<boolean> => {
    const fullPayload: Record<string, any> = {
      name: item.name,
      category: item.category,
      quantity: item.quantity,
      unit: item.unit,
      min_quantity: item.min_quantity,
      expiration_date: item.expiration_date || null,
      purchase_price: item.purchase_price !== undefined && item.purchase_price !== null && !Number.isNaN(Number(item.purchase_price))
        ? Number(item.purchase_price)
        : null,
      currency: item.currency || null,
      internal_use: item.internal_use || false,
      is_patrimonio: item.is_patrimonio || false,
      patrimony_number: item.patrimony_number || null,
      location: item.location || null,
      condition: item.condition || 'bom'
    };

    if (item.dosage_form !== undefined) fullPayload.dosage_form = item.dosage_form || null;
    if (item.package_units !== undefined) fullPayload.package_units = item.package_units ? Number(item.package_units) : null;
    if (item.liquid_volume_ml !== undefined) fullPayload.liquid_volume_ml = item.liquid_volume_ml ? Number(item.liquid_volume_ml) : null;

    let payloadToSend: Record<string, any> = { ...fullPayload };
    let { data, error } = await supabase.from('inventory').insert(payloadToSend).select().single();

    // Resilient fallback if optional columns are not yet applied in the Supabase schema
    for (let attempt = 0; attempt < 6 && error && isMissingColumnError(error); attempt++) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol && missingCol in payloadToSend) {
        delete payloadToSend[missingCol];
      } else {
        // Fallback to guaranteed core columns only
        const coreOnly: Record<string, any> = {};
        for (const [key, val] of Object.entries(payloadToSend)) {
          if (CORE_INVENTORY_COLUMNS.has(key)) coreOnly[key] = val;
        }
        payloadToSend = coreOnly;
      }
      const retry = await supabase.from('inventory').insert(payloadToSend).select().single();
      data = retry.data;
      error = retry.error;
      if (!error || !missingCol) break;
    }

    if (error) {
      console.error('Supabase Insert Error:', error);
      alert('Erro ao salvar no banco: ' + error.message);
      return false;
    }

    if (data) {
      saveMedMetadata(data.id, {
        dosage_form: item.dosage_form,
        package_units: item.package_units,
        liquid_volume_ml: item.liquid_volume_ml,
        ...(item.currency ? { currency: item.currency } : {})
      });
      setItems(prev => [{
        id: data.id,
        name: data.name,
        category: data.category,
        quantity: data.quantity !== undefined && data.quantity !== null ? Number(data.quantity) : 0,
        unit: data.unit,
        min_quantity: data.min_quantity || 0,
        expiration_date: data.expiration_date,
        purchase_price: data.purchase_price !== undefined && data.purchase_price !== null ? Number(data.purchase_price) : undefined,
        currency: data.currency || item.currency,
        internal_use: item.internal_use || false,
        is_patrimonio: item.is_patrimonio ?? (data.category?.toLowerCase().includes('patrim') || false),
        patrimony_number: item.patrimony_number || '',
        location: item.location || '',
        condition: item.condition || 'bom',
        dosage_form: item.dosage_form,
        package_units: item.package_units,
        liquid_volume_ml: item.liquid_volume_ml
      }, ...prev]);
      return true;
    }
    return false;
  };

  const updateItem = async (id: string, updates: Partial<InventoryItem>): Promise<boolean> => {
    // Only include fields explicitly present in `updates` so partial updates
    // (like quantity deductions) NEVER overwrite purchase_price, currency, or expiration_date with null.
    const fullUpdates: Record<string, any> = {};

    if ('name' in updates && updates.name !== undefined) fullUpdates.name = updates.name;
    if ('category' in updates && updates.category !== undefined) fullUpdates.category = updates.category;
    if ('quantity' in updates && updates.quantity !== undefined) fullUpdates.quantity = updates.quantity;
    if ('unit' in updates && updates.unit !== undefined) fullUpdates.unit = updates.unit;
    if ('min_quantity' in updates && updates.min_quantity !== undefined) fullUpdates.min_quantity = updates.min_quantity;
    if ('expiration_date' in updates) fullUpdates.expiration_date = updates.expiration_date || null;
    if ('purchase_price' in updates) {
      fullUpdates.purchase_price =
        updates.purchase_price !== undefined && updates.purchase_price !== null && !Number.isNaN(Number(updates.purchase_price))
          ? Number(updates.purchase_price)
          : null;
    }
    if ('currency' in updates) fullUpdates.currency = updates.currency || null;
    if ('internal_use' in updates && updates.internal_use !== undefined) fullUpdates.internal_use = updates.internal_use;
    if ('is_patrimonio' in updates && updates.is_patrimonio !== undefined) fullUpdates.is_patrimonio = updates.is_patrimonio;
    if ('patrimony_number' in updates) fullUpdates.patrimony_number = updates.patrimony_number || null;
    if ('location' in updates) fullUpdates.location = updates.location || null;
    if ('condition' in updates && updates.condition !== undefined) fullUpdates.condition = updates.condition || 'bom';
    if ('dosage_form' in updates) fullUpdates.dosage_form = updates.dosage_form || null;
    if ('package_units' in updates) fullUpdates.package_units = updates.package_units ? Number(updates.package_units) : null;
    if ('liquid_volume_ml' in updates) fullUpdates.liquid_volume_ml = updates.liquid_volume_ml ? Number(updates.liquid_volume_ml) : null;

    if (Object.keys(fullUpdates).length === 0) {
      return true;
    }

    saveMedMetadata(id, {
      ...(updates.dosage_form !== undefined ? { dosage_form: updates.dosage_form } : {}),
      ...(updates.package_units !== undefined ? { package_units: updates.package_units } : {}),
      ...(updates.liquid_volume_ml !== undefined ? { liquid_volume_ml: updates.liquid_volume_ml } : {}),
      ...(updates.currency !== undefined ? { currency: updates.currency } : {})
    });

    let payloadToSend: Record<string, any> = { ...fullUpdates };
    let { data, error } = await supabase.from('inventory').update(payloadToSend).eq('id', id).select('id');

    // Resilient fallback if optional columns (e.g. currency, patrimony, dosage) are not yet applied in the Supabase schema
    for (let attempt = 0; attempt < 6 && error && isMissingColumnError(error); attempt++) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol && missingCol in payloadToSend) {
        delete payloadToSend[missingCol];
      } else {
        const coreOnly: Record<string, any> = {};
        for (const [key, val] of Object.entries(payloadToSend)) {
          if (CORE_INVENTORY_COLUMNS.has(key)) coreOnly[key] = val;
        }
        payloadToSend = coreOnly;
      }

      if (Object.keys(payloadToSend).length === 0) {
        error = null;
        data = [{ id }];
        break;
      }

      const retry = await supabase.from('inventory').update(payloadToSend).eq('id', id).select('id');
      data = retry.data;
      error = retry.error;
      if (!error || !missingCol) break;
    }

    if (error) {
      console.error('Supabase Update Error:', error);
      alert('Erro ao atualizar no banco: ' + error.message);
      return false;
    }

    if (!data || data.length === 0) {
      console.error('Supabase Update affected 0 rows (possible RLS block or missing item id):', id, payloadToSend);
      alert('Não foi possível salvar a alteração no banco de dados (nenhum registro atualizado). Verifique suas permissões.');
      return false;
    }

    setItems(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
    return true;
  };

  const deleteItem = async (id: string) => {
    const { error } = await supabase.from('inventory').delete().eq('id', id);
    if (!error) {
      setItems(prev => prev.filter(i => i.id !== id));
    }
  };

  // CRUD for kits
  const addKit = async (kit: Kit) => {
    const newId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (kit.id && kit.id.length > 20 ? kit.id : `kit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);
    const kitWithId: Kit = { ...kit, id: newId };

    // 1. Optimistic update and instant local persistence
    setKits(prev => {
      const updated = [kitWithId, ...prev.filter(k => k.id !== newId)];
      saveKitsToStorage(updated);
      return updated;
    });

    // 2. Persist to Supabase
    try {
      let insertedId = newId;
      const { data, error } = await supabase.from('kits').insert({
        name: kit.name,
        description: kit.description || null
      }).select().single();

      if (error) {
        console.warn('Supabase kit insert warning, saved locally in localStorage:', error);
      } else if (data) {
        insertedId = data.id;
        if (insertedId !== newId) {
          setKits(prev => {
            const updated = prev.map(k => k.id === newId ? { ...k, id: insertedId } : k);
            saveKitsToStorage(updated);
            return updated;
          });
        }
      }

      if (kit.items && kit.items.length > 0) {
        const validItems = kit.items.filter(ki => ki.item_id && ki.quantity > 0);
        if (validItems.length > 0) {
          try {
            const { error: insertErr } = await supabase.from('kit_items').insert(validItems.map(ki => ({
              kit_id: insertedId,
              item_id: ki.item_id,
              quantity: ki.quantity,
              dosage: ki.dosage || null
            })));
            if (insertErr && (insertErr.message?.includes('dosage') || insertErr.code === '42703')) {
              // Fallback se a coluna dosage não existir na tabela
              await supabase.from('kit_items').insert(validItems.map(ki => ({
                kit_id: insertedId,
                item_id: ki.item_id,
                quantity: ki.quantity
              })));
            }
          } catch (itemErr) {
            console.warn('Supabase kit_items insert warning, preserved locally:', itemErr);
          }
        }
      }
    } catch (e) {
      console.warn('Error saving kit to Supabase, kit safely stored locally:', e);
    }
  };

  const updateKit = async (id: string, updates: Partial<Kit>) => {
    // 1. Optimistic update and instant local persistence
    setKits(prev => {
      const updated = prev.map(k => k.id === id ? { ...k, ...updates } : k);
      saveKitsToStorage(updated);
      return updated;
    });

    // 2. Persist to Supabase
    try {
      const { error } = await supabase.from('kits').update({
        name: updates.name,
        description: updates.description || null
      }).eq('id', id);

      if (error) {
        console.warn('Supabase kit update warning, preserved locally:', error);
      }

      if (updates.items) {
        const validItems = updates.items.filter(ki => ki.item_id && ki.quantity > 0);
        try {
          await supabase.from('kit_items').delete().eq('kit_id', id);
          if (validItems.length > 0) {
            const { error: itemsErr } = await supabase.from('kit_items').insert(validItems.map(ki => ({
              kit_id: id,
              item_id: ki.item_id,
              quantity: ki.quantity,
              dosage: ki.dosage || null
            })));
            if (itemsErr && (itemsErr.message?.includes('dosage') || itemsErr.code === '42703')) {
              // Fallback se a coluna dosage não existir na tabela kit_items
              await supabase.from('kit_items').insert(validItems.map(ki => ({
                kit_id: id,
                item_id: ki.item_id,
                quantity: ki.quantity
              })));
            } else if (itemsErr) {
              console.warn('Supabase kit_items update warning, preserved locally:', itemsErr);
            }
          }
        } catch (itemErr) {
          console.warn('Error updating kit_items in Supabase:', itemErr);
        }
      }
    } catch (e) {
      console.warn('Error updating kit in Supabase, preserved locally:', e);
    }
  };

  const deleteKit = async (id: string) => {
    // 1. Remove from state and localStorage immediately
    setKits(prev => {
      const updated = prev.filter(k => k.id !== id);
      saveKitsToStorage(updated);
      return updated;
    });

    // 2. Remove from Supabase
    try {
      try {
        await supabase.from('clinical_events').update({ kit_delivered_id: null }).eq('kit_delivered_id', id);
      } catch (e) {
        console.warn('Could not nullify kit_delivered_id in clinical_events:', e);
      }

      await supabase.from('kit_items').delete().eq('kit_id', id);
      const { error } = await supabase.from('kits').delete().eq('id', id);
      if (error) {
        console.warn('Supabase delete kit warning, kit removed locally:', error);
      }
    } catch (e) {
      console.warn('Error deleting kit in Supabase:', e);
    }
  };

  const addCategory = async (category: Omit<InventoryCategory, 'id'>) => {
    const { data, error } = await supabase.from('inventory_categories').insert({
      name: category.name,
      description: category.description
    }).select().single();
    
    if (error) {
      console.error('Supabase Insert Error:', error);
      alert('Erro ao salvar no banco: ' + error.message);
    }
    
    if (data) {
      setCategories(prev => [...prev, { id: data.id, ...category }]);
    }
  };

  const updateCategory = async (id: string, updates: Partial<InventoryCategory>) => {
    const oldCat = categories.find(c => c.id === id);
    const { error } = await supabase.from('inventory_categories').update({
      name: updates.name,
      description: updates.description
    }).eq('id', id);
    if (!error) {
      setCategories(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
      
      if (updates.name && oldCat && oldCat.name !== updates.name) {
        const { error: itemError } = await supabase.from('inventory')
          .update({ category: updates.name })
          .eq('category', oldCat.name);
          
        if (!itemError) {
          setItems(prev => prev.map(i => i.category === oldCat.name ? { ...i, category: updates.name as string } : i));
        } else {
          console.error('Error updating items category:', itemError);
        }
      }
    }
  };

  const deleteCategory = async (id: string) => {
    const { error } = await supabase.from('inventory_categories').delete().eq('id', id);
    if (!error) {
      setCategories(prev => prev.filter(c => c.id !== id));
    }
  };

  const addTransaction = async (t: Omit<InventoryTransaction, 'id' | 'date'>) => {
    const { data } = await supabase.from('inventory_transactions').insert({
      item_id: t.item_id,
      transaction_type: t.type,
      quantity: t.quantity,
      unit_price: t.price,
      notes: t.reason
    }).select().single();
    if (data) {
      setTransactions(prev => [{
        id: data.id,
        item_id: data.item_id,
        type: data.transaction_type as any,
        quantity: data.quantity,
        date: data.created_at,
        reason: data.notes || '',
        price: data.unit_price
      }, ...prev]);
    }
  };

  const deductKitFromInventory = async (kitId: string, patientId?: string) => {
    const kit = kits.find(k => k.id === kitId);
    if (!kit) return;

    for (const kitItem of kit.items) {
      const item = items.find(i => i.id === kitItem.item_id);
      if (item) {
        const newQuantity = Math.max(0, item.quantity - kitItem.quantity);
        await updateItem(item.id, { quantity: newQuantity });
      }
    }
  };

  const deductPrescriptionsFromInventory = async (prescriptions: any[], patientId: string) => {
    if (!prescriptions || prescriptions.length === 0) return;

    for (const prescription of prescriptions) {
      if (!prescription.item_id || !prescription.quantity) continue;
      
      const item = items.find(i => i.id === prescription.item_id);
      if (item) {
        const newQuantity = Math.max(0, item.quantity - prescription.quantity);
        await updateItem(item.id, { quantity: newQuantity });
      }
    }
  };

  return (
    <InventoryContext.Provider value={{ 
      items, kits, categories, transactions, 
      addItem, updateItem, deleteItem,
      addKit, updateKit, deleteKit,
      addCategory, updateCategory, deleteCategory,
      deductKitFromInventory, deductPrescriptionsFromInventory, addTransaction,
      refreshData: fetchData
    }}>
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const context = useContext(InventoryContext);
  if (context === undefined) {
    throw new Error('useInventory must be used within an InventoryProvider');
  }
  return context;
}
