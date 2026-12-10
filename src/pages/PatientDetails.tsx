import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, FileText, Activity, Home, Calendar, User, Weight, X, Stethoscope, Clock, BriefcaseMedical, Heart, Send, CheckCircle2, Sparkles, Package, Edit2, Trash2, Save, MessageSquare, Building2, History, RotateCcw, AlertTriangle, AlertCircle, UserCheck, UserX, Download, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { usePatients } from '../contexts/PatientContext';
import { ClinicalEvent } from '../lib/mockData';
import { calculateAge, cn, formatLocalDate, parseLocalDate, formatDisplayDate } from '../lib/utils';
import { calculateMedicationDuration } from '../lib/medicationUtils';
import { StatusBadge } from '../components/StatusBadge';
import { GrowthCharts, GrowthChartsExportView } from '../components/GrowthCharts';
import { exportClinicalHistoryPdf } from '../utils/exportClinicalHistoryPdf';
import { PatientProfile } from '../components/PatientProfile';
import { differenceInMonths, addDays, differenceInDays } from 'date-fns';
import { useInventory } from '../contexts/InventoryContext';
import { useAtendimento } from '../contexts/AtendimentoContext';
import { useVisits } from '../contexts/VisitContext';
import { useNotification } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useImpact } from '../contexts/ImpactContext';
import { matchDefaultKitByIdOrName, matchInventoryItem } from '../lib/defaultNutritionKits';
import { evaluateNutritionalStatus, calculateWeightForHeightZScore } from '../lib/whoStandards';
import { sponsorshipService } from '../services/sponsorshipService';

// Helper to calculate Z-score and nutritional status strictly based on WHO Child Growth Standards
const calculateZScoreAndStatus = (
  weight: number, 
  height: number, 
  gender: 'M' | 'F', 
  ageInMonths?: number,
  muac?: number,
  hasEdema?: boolean | string
) => {
  const result = evaluateNutritionalStatus({
    weight,
    height,
    gender,
    ageInMonths,
    muac,
    hasBilateralEdema: hasEdema
  });

  return {
    zScore: result.zScore,
    status: result.status,
    stuntingStatus: result.stuntingStatus,
    underweightStatus: result.underweightStatus,
    hfaZScore: result.hfaZScore,
    wfaZScore: result.wfaZScore,
    criteriaExplanation: result.criteriaExplanation
  };
};

export function PatientDetails() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { addEvent, updateEvent, deleteEvent, updatePatient, patients, events } = usePatients();
  const { items, kits, deductKitFromInventory, deductPrescriptionsFromInventory } = useInventory();
  const { agendarVisita, visits } = useVisits();
  const { agendarAtendimento, concluirAtendimento, concluirAtendimentosPorPaciente, iniciarAtendimento, iniciarAtendimentoPorPaciente, adicionarNaFila, atendimentos, removerAtendimentosPorPaciente, cancelarAtendimentoHoje } = useAtendimento();
  const { sendNotification } = useNotification();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const { addFeedItem } = useImpact();
  const isObserver = user?.role === 'OBSERVER';
  
  const searchParams = new URLSearchParams(location.search);
  const action = searchParams.get('action');
  const aptId = searchParams.get('aptId');

  const [activeTab, setActiveTab] = useState<'resumo' | 'ficha' | 'historico'>('resumo');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const exportChartsRef = useRef<HTMLDivElement | null>(null);
  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [activeSessionAptId, setActiveSessionAptId] = useState<string | null>(aptId || null);

  // Hospitalization State
  const [isHospitalizationModalOpen, setIsHospitalizationModalOpen] = useState(false);
  const [hospHospitalName, setHospHospitalName] = useState('Hospital Geral');
  const [hospDate, setHospDate] = useState(formatLocalDate(new Date()));
  const [hospReason, setHospReason] = useState('Desnutrição Aguda Grave com complicações clínicas');
  const [hospNotes, setHospNotes] = useState('');
  const [isSavingHospitalization, setIsSavingHospitalization] = useState(false);

  // Hospital Discharge State
  const [isDischargeModalOpen, setIsDischargeModalOpen] = useState(false);
  const [hospDischargeDate, setHospDischargeDate] = useState(formatLocalDate(new Date()));
  const [hospDischargeStatus, setHospDischargeStatus] = useState<string>('Adequado');
  const [hospDischargeReturnDate, setHospDischargeReturnDate] = useState<string>(formatLocalDate(addDays(new Date(), 7)));
  const [hospDischargeWeight, setHospDischargeWeight] = useState<string>('');
  const [hospDischargeHeight, setHospDischargeHeight] = useState<string>('');
  const [hospDischargeNotes, setHospDischargeNotes] = useState('');
  const [isSavingDischarge, setIsSavingDischarge] = useState(false);

  // Observer Observation Modal State
  const [isObservationModalOpen, setIsObservationModalOpen] = useState(false);
  const [observationDate, setObservationDate] = useState(formatLocalDate(new Date()));
  const [observationProfessional, setObservationProfessional] = useState(user?.name || '');
  const [observationNotes, setObservationNotes] = useState('');
  const [isSavingObservation, setIsSavingObservation] = useState(false);
  
  // Return to Waiting List State (for absent/missing children)
  const [isInWaitingList, setIsInWaitingList] = useState(false);
  const [isReturnToWaitingModalOpen, setIsReturnToWaitingModalOpen] = useState(false);
  const [returnToWaitingReason, setReturnToWaitingReason] = useState('Criança faltosa no programa nutricional. Já possui cadastro ativo e estava em atendimento ambulatorial.');
  const [isSubmittingReturnToWaiting, setIsSubmittingReturnToWaiting] = useState(false);
  const [showWaitingListSuccess, setShowWaitingListSuccess] = useState(false);

  // Close Care (Encerrar Atendimento) State
  const [isCloseCareModalOpen, setIsCloseCareModalOpen] = useState(false);
  const [closeCareReason, setCloseCareReason] = useState('');
  const [closeCareDate, setCloseCareDate] = useState(formatLocalDate(new Date()));
  const [isSubmittingCloseCare, setIsSubmittingCloseCare] = useState(false);
  const [showCloseCareSuccess, setShowCloseCareSuccess] = useState(false);
  
  const patient = patients.find(p => p.id === id);
  const isPatientClosed = patient?.status === 'Encerrado' || patient?.status === 'Encerrada';

  // Check if patient is currently in the waiting list
  useEffect(() => {
    const checkWaitingStatus = async () => {
      if (!patient?.name) return;
      try {
        const { data, error } = await supabase
          .from('waiting_list')
          .select('id, name')
          .ilike('name', patient.name.trim())
          .limit(1);
        if (!error && data && data.length > 0) {
          setIsInWaitingList(true);
        } else {
          setIsInWaitingList(false);
        }
      } catch (err) {
        console.warn('Erro ao checar status na fila de espera:', err);
      }
    };
    checkWaitingStatus();
  }, [patient?.name]);
  const patientVisits = (visits || []).filter(v => v.patient_id === id && v.status === 'completed').map(v => ({
    id: v.id,
    patient_id: v.patient_id,
    event_type: 'acs_visit' as const,
    date: v.date,
    notes: v.observations || 'Visita domiciliar realizada.',
    professional: 'ACS'
  }));
  const patientEvents = [...events.filter(e => e.patient_id === id), ...patientVisits].sort((a, b) => {
    const diff = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (diff !== 0) return diff;
    return (b.id || '').localeCompare(a.id || '');
  });

  const isPatientHospitalized = useMemo(() => {
    if (patient?.status === 'Internada' || patient?.status === 'Internado') return true;
    const latestEvent = patientEvents.find(e => e.event_type !== 'acs_visit' && e.event_type !== 'observation') || patientEvents[0];
    if (latestEvent?.nutritional_status === 'Internada' || latestEvent?.nutritional_status === 'Internado') return true;
    if (latestEvent?.notes?.includes('[INTERNAÇÃO HOSPITALAR]') && !latestEvent?.notes?.includes('[ALTA HOSPITALAR]')) return true;
    if (latestEvent?.notes?.includes('Internada: Sim') && !latestEvent?.notes?.includes('[ALTA HOSPITALAR]')) return true;
    return false;
  }, [patient?.status, patientEvents]);

  // Helper to match a clinical consultation to its corresponding home visit (scheduled for the following week)
  const getVisitForEvent = (eventDate: string) => {
    if (!visits || !patient) return null;
    const pVisits = visits.filter(v => v.patient_id === patient.id);
    const pDate = parseLocalDate(eventDate);

    // 1. Prioritize COMPLETED visits
    // 1a. Direct match by last_clinical_date
    const directCompleted = pVisits.find(v => v.status === 'completed' && v.last_clinical_date === eventDate);
    if (directCompleted) return directCompleted;

    // 1b. Weekly cycle proximity match: visit occurred in the following week window (1 to 13 days after eventDate)
    const proximityCompleted = pVisits.find(v => {
      if (v.status !== 'completed') return false;
      const diff = differenceInDays(parseLocalDate(v.date), pDate);
      return diff >= 1 && diff <= 13;
    });
    if (proximityCompleted) return proximityCompleted;

    // 2. Fallback to PENDING visits
    // 2a. Direct match by last_clinical_date
    const directPending = pVisits.find(v => v.status === 'pending' && v.last_clinical_date === eventDate);
    if (directPending) return directPending;

    // 2b. Proximity match for pending visit (scheduled in the following week)
    const proximityPending = pVisits.find(v => {
      if (v.status !== 'pending') return false;
      const diff = differenceInDays(parseLocalDate(v.date), pDate);
      return diff >= 1 && diff <= 13;
    });
    if (proximityPending) return proximityPending;

    return null;
  };

  const formatProfessionalName = (prof?: string) => {
    if (!prof) return 'Profissional';
    if (prof === 'Dra. Helena (Logada)' || prof.includes('(Logada)') || prof === 'Dra. Helena') {
      return user?.name || 'Profissional';
    }
    if (prof === 'db5a34ae-1fd2-44ac-8135-f1a0bea91c29') return 'Amos Inacio';
    if (prof === '417afa81-df6d-406e-b605-86beec9da3f0') return 'Lucas Wagner';
    if (user && user.id === prof) return user.name;
    if (prof.includes('-') && prof.length > 20) return 'Amos Inacio';
    return prof;
  };

  const retroDateParam = searchParams.get('date');

  useEffect(() => {
    if (isObserver) {
      if (action || aptId) {
        navigate(`/nutrition/patients/${id}`, { replace: true });
      }
      return;
    }
    if (action === 'new-followup') {
      const targetDate = retroDateParam || formatLocalDate(new Date());
      setEventDate(targetDate);
      const defaultReturnDate = parseLocalDate(targetDate);
      if (!isNaN(defaultReturnDate.getTime())) {
        defaultReturnDate.setDate(defaultReturnDate.getDate() + 14);
        setReturnDate(formatLocalDate(defaultReturnDate));
      } else {
        const fallbackReturn = new Date();
        fallbackReturn.setDate(fallbackReturn.getDate() + 14);
        setReturnDate(formatLocalDate(fallbackReturn));
      }
      setProfessional(user?.name || '');
      setEditingEventId(null);
      setIsModalOpen(true);
      if (patient) {
        const isRetro = targetDate < formatLocalDate(new Date());
        if (!isRetro) {
          iniciarAtendimentoPorPaciente(patient.id, patient.name).then(newAptId => {
            if (newAptId) setActiveSessionAptId(newAptId);
          });
          sendNotification('Atendimento Iniciado', `${patient.name} começou a ser atendido(a) na clínica agora.`, 'info');
        }
      }
    } else if (action === 'edit-last') {
      const lastEvent = patientEvents[0];
      if (lastEvent) {
        setActiveSessionAptId(null);
        setEditingEventId(lastEvent.id);
        setNewWeight(lastEvent.weight?.toString() || '');
        setNewHeight(lastEvent.height?.toString() || '');
        setNewMuac(lastEvent.muac?.toString() || '');
        setNewHead(lastEvent.head_circumference?.toString() || '');
        setNewNotes(lastEvent.notes || '');
        setReturnDate(lastEvent.return_date || (!lastEvent.is_discharge && lastEvent.date ? formatLocalDate(addDays(parseLocalDate(lastEvent.date), 14)) : ''));
        setSelectedKits(lastEvent.kit_delivered || []);
        if (lastEvent.prescriptions && lastEvent.prescriptions.length > 0) {
          setPrescriptions(lastEvent.prescriptions.map((p: any, idx: number) => ({
            id: p.id ? p.id.toString() : `p-${idx}-${Date.now()}`,
            item_id: p.item_id || '',
            medication: p.medication || '',
            treatment: p.treatment || '',
            duration_days: p.duration_days?.toString() || '',
            quantity: p.quantity?.toString() || '1',
            start_date: p.start_date || ''
          })));
        } else {
          setPrescriptions([{ id: '1', item_id: '', medication: '', treatment: '', duration_days: '', quantity: '1', start_date: '' }]);
        }
        setEventDate(lastEvent.date);
        setIsModalOpen(true);
      }
    } else if (action === 'referral') {
      setRefProfessional(user?.name || '');
      setIsReferralModalOpen(true);
    }
  }, [action, aptId, patient?.id, retroDateParam]);

  const handleOpenNewFollowup = () => {
    const defaultReturnDate = new Date();
    defaultReturnDate.setDate(defaultReturnDate.getDate() + 14);
    
    setEventDate(formatLocalDate(new Date()));
    setNewWeight('');
    setNewHeight('');
    setNewMuac('');
    setNewHead('');
    setNewNotes('');
    setReturnDate(formatLocalDate(defaultReturnDate));
    setSelectedKits([]);
    setPrescriptions([{ id: '1', item_id: '', medication: '', treatment: '', duration_days: '', quantity: '1', start_date: '' }]);
    setProfessional(user?.name || '');
    setEditingEventId(null);
    setIsModalOpen(true);

    if (patient) {
      iniciarAtendimentoPorPaciente(patient.id, patient.name).then(newAptId => {
        if (newAptId) setActiveSessionAptId(newAptId);
      });
      sendNotification('Atendimento Iniciado', `${patient.name} começou a ser atendido(a) na clínica agora.`, 'info');
    }
  };

  const handleCancelFollowup = async () => {
    setIsModalOpen(false);
    navigate(`/nutrition/patients/${patient.id}`, { replace: true });

    // Reset form fields
    setNewWeight(''); 
    setNewHeight(''); 
    setNewMuac(''); 
    setNewHead(''); 
    setNewNotes(''); 
    setSelectedKits([]);
    setPrescriptions([{ id: '1', item_id: '', medication: '', treatment: '', duration_days: '', quantity: '', start_date: '' }]);

    if (editingEventId) {
      setEditingEventId(null);
      return;
    }

    // New attendance was cancelled: remove patient from queue
    if (patient) {
      await cancelarAtendimentoHoje(patient.id, activeSessionAptId || aptId);
      setActiveSessionAptId(null);
      sendNotification(
        'Atendimento Cancelado',
        `O atendimento de ${patient.name} foi cancelado e a criança foi retirada da fila.`,
        'info'
      );
    }
  };

  const handleEditPastEvent = async (event: any) => {
    const isConfirmed = await confirm({
      title: 'Confirmar Edição do Atendimento',
      message: `Tem certeza que deseja alterar os dados do atendimento do dia ${parseLocalDate(event.date).toLocaleDateString('pt-BR')}? Alterações em dados clínicos devem ser feitas com responsabilidade.`,
      confirmText: 'Prosseguir com Edição',
      cancelText: 'Cancelar',
      type: 'warning'
    });

    if (!isConfirmed) return;

    setActiveSessionAptId(null);
    setEditingEventId(event.id);
    setNewWeight(event.weight?.toString() || '');
    setNewHeight(event.height?.toString() || '');
    setNewMuac(event.muac?.toString() || '');
    setNewHead(event.head_circumference?.toString() || '');
    setNewNotes(event.notes || '');
    setReturnDate(event.return_date || (!event.is_discharge && event.date ? formatLocalDate(addDays(parseLocalDate(event.date), 14)) : ''));
    setSelectedKits(event.kit_delivered || []);
    if (event.prescriptions && event.prescriptions.length > 0) {
      setPrescriptions(event.prescriptions.map((p: any, idx: number) => ({
        id: p.id ? p.id.toString() : `p-${idx}-${Date.now()}`,
        item_id: p.item_id || '',
        medication: p.medication || '',
        treatment: p.treatment || '',
        duration_days: p.duration_days?.toString() || '',
        quantity: p.quantity?.toString() || '1',
        start_date: p.start_date || ''
      })));
    } else {
      setPrescriptions([{ id: '1', item_id: '', medication: '', treatment: '', duration_days: '', quantity: '1', start_date: '' }]);
    }
    setProfessional(event.professional || user?.name || '');
    setEventDate(event.date);
    setIsModalOpen(true);
  };

  const handleDeleteEvent = async (eventId: string, eventDate: string) => {
    const isConfirmed = await confirm({
      title: 'Confirmar Exclusão de Atendimento',
      message: `Tem certeza que deseja excluir o atendimento do dia ${parseLocalDate(eventDate).toLocaleDateString('pt-BR')}? Esta ação não pode ser desfeita.`,
      confirmText: 'Excluir Atendimento',
      cancelText: 'Cancelar',
      type: 'danger'
    });

    if (!isConfirmed) return;

    try {
      await deleteEvent(eventId);
      sendNotification('Atendimento Excluído', 'O atendimento foi excluído com sucesso.', 'info');
    } catch (error) {
      console.error('Erro ao excluir atendimento:', error);
      sendNotification('Erro', 'Não foi possível excluir o atendimento.', 'error');
    }
  };

  const [isImpactModalOpen, setIsImpactModalOpen] = useState(false);
  const [impactMessage, setImpactMessage] = useState('');
  const [showImpactSuccess, setShowImpactSuccess] = useState(false);
  const [showQueueSuccess, setShowQueueSuccess] = useState(false);

  // Form state
  const [eventDate, setEventDate] = useState(formatLocalDate(new Date()));
  const [newWeight, setNewWeight] = useState('');
  const [newHeight, setNewHeight] = useState('');
  const [newMuac, setNewMuac] = useState('');
  const [newHead, setNewHead] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [professional, setProfessional] = useState(user?.name || '');
  const [selectedKits, setSelectedKits] = useState<string[]>([]);
  const [prescriptions, setPrescriptions] = useState([{ id: '1', item_id: '', medication: '', treatment: '', duration_days: '', quantity: '1', start_date: '' }]);

  // Referral Modal State
  const [refProfessional, setRefProfessional] = useState(user?.name || '');
  const [refWeight, setRefWeight] = useState('');
  const [refHeight, setRefHeight] = useState('');
  const [refPE, setRefPE] = useState('');
  const [refStatus, setRefStatus] = useState('DAG');
  const [isHospitalized, setIsHospitalized] = useState<'Sim' | 'Não'>('Não');
  const [hospitalName, setHospitalName] = useState('');
  const [edema, setEdema] = useState<'Sim' | 'Não'>('Não');
  const [edemaLocation, setEdemaLocation] = useState('');
  const [referralReason, setReferralReason] = useState('');
  const [otherReason, setOtherReason] = useState('');

  // Sync state with user when auth resolves
  useEffect(() => {
    if (user?.name) {
      if (!professional) setProfessional(user.name);
      if (!refProfessional) setRefProfessional(user.name);
      if (!observationProfessional) setObservationProfessional(user.name);
    }
  }, [user?.name]);

  // Active Medication Editing State
  const [editingMedicationIndex, setEditingMedicationIndex] = useState<number | null>(null);
  const [editedMedication, setEditedMedication] = useState<{ medication: string, treatment: string, duration_days?: string, start_date?: string }>({ medication: '', treatment: '' });
  // Find latest events with specific measurements
  const latestWeightEvent = patientEvents.find(e => e.weight !== undefined);
  const latestHeightEvent = patientEvents.find(e => e.height !== undefined);
  const latestMuacEvent = patientEvents.find(e => e.muac !== undefined);
  const latestHeadEvent = patientEvents.find(e => e.head_circumference !== undefined);
  
  // For the diagnosis/Z-score, we use the latest clinical visit (not ACS visit and not observer notes)
  const latestClinicalEvent = patientEvents.find(e => e.event_type !== 'acs_visit' && e.event_type !== 'observation') || patientEvents[0];

  // Previous clinical consultation for displaying on new follow-up form
  const lastConsultation = editingEventId 
    ? patientEvents.find(e => e.id !== editingEventId && e.event_type !== 'acs_visit' && e.event_type !== 'observation')
    : (patientEvents.find(e => e.event_type !== 'acs_visit' && e.event_type !== 'observation') || null);

  const handleSaveObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!observationNotes.trim() || !patient) return;
    setIsSavingObservation(true);
    try {
      const newEvent: ClinicalEvent = {
        id: Math.random().toString(36).substring(2, 9),
        patient_id: patient.id,
        event_type: 'observation',
        date: observationDate,
        notes: observationNotes.trim(),
        professional: observationProfessional.trim() || user?.name || 'Profissional Observador'
      };
      await addEvent(newEvent);
      setIsObservationModalOpen(false);
      setObservationNotes('');
      setActiveTab('historico');
    } catch (err) {
      console.error('Erro ao salvar observação:', err);
      alert('Erro ao salvar observação clínica.');
    } finally {
      setIsSavingObservation(false);
    }
  };

  // Produtos nutricionais e complementares entregues nos kits para esta criança
  const activeKitProducts = useMemo(() => {
    if (!latestClinicalEvent?.kit_delivered || latestClinicalEvent.kit_delivered.length === 0) return [];
    const products: {
      kitId: string;
      kitName: string;
      itemId: string;
      itemName: string;
      category: string;
      quantity: number;
      unit: string;
      dosage?: string;
    }[] = [];

    latestClinicalEvent.kit_delivered.forEach(kitId => {
      const kit = kits.find(k => k.id === kitId) || matchDefaultKitByIdOrName(kitId);
      if (kit) {
        kit.items.forEach(kitItem => {
          const invItem = items.find(i => i.id === kitItem.item_id) || matchInventoryItem({ itemId: kitItem.item_id, itemName: (kitItem as any).item_name }, items);
          products.push({
            kitId: kit.id,
            kitName: kit.name,
            itemId: invItem?.id || kitItem.item_id,
            itemName: invItem?.name || (kitItem as any).item_name || 'Insumo Nutricional',
            category: invItem?.category || 'Nutrição',
            quantity: kitItem.quantity,
            unit: invItem?.unit || 'un',
            dosage: kitItem.dosage
          });
        });
      }
    });
    return products;
  }, [latestClinicalEvent, kits, items]);

  const activeMedications = [...(latestClinicalEvent?.prescriptions || [])];
  if (latestClinicalEvent?.kit_delivered) {
    latestClinicalEvent.kit_delivered.forEach(kitId => {
      const kit = kits.find(k => k.id === kitId) || matchDefaultKitByIdOrName(kitId);
      if (kit) {
        kit.items.forEach(kitItem => {
          const invItem = items.find(i => i.id === kitItem.item_id) || matchInventoryItem({ itemId: kitItem.item_id, itemName: (kitItem as any).item_name }, items);
          if (invItem) {
            const cat = invItem.category?.toLowerCase() || '';
            const isMedication = cat.includes('medicamento') || cat.includes('remédio') || cat.includes('remedio') || cat.includes('suplemento');
            
            if (isMedication) {
              const alreadyHas = activeMedications.some(p => p.item_id === invItem.id || p.medication.toLowerCase() === invItem.name.toLowerCase());
              if (!alreadyHas) {
                activeMedications.push({
                  item_id: invItem.id,
                  medication: invItem.name,
                  treatment: kitItem.dosage ? `${kitItem.dosage} (Kit: ${kit.name})` : `Via Kit: ${kit.name}`,
                  duration_days: undefined,
                  quantity: kitItem.quantity ? (kitItem.quantity as any) : undefined,
                });
              }
            }
          }
        });
      }
    });
  }

  const handleExportPdf = async () => {
    if (!patient || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      // Allow React to mount GrowthChartsExportView and Recharts to render SVGs
      await new Promise((resolve) => setTimeout(resolve, 250));
      await exportClinicalHistoryPdf({
        patient,
        events: patientEvents,
        latestWeightEvent,
        latestHeightEvent,
        latestMuacEvent,
        latestHeadEvent,
        latestClinicalEvent,
        items,
        kits,
        getVisitForEvent,
        formatProfessionalName,
        isHospitalized: isPatientHospitalized,
        chartsContainer: exportChartsRef.current,
      });
    } catch (err) {
      console.error('Erro ao exportar histórico clínico em PDF:', err);
      alert('Não foi possível gerar o PDF do histórico clínico. Tente novamente.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDeleteMedication = (index: number) => {
    if (!latestClinicalEvent) return;
    const newMeds = [...activeMedications];
    newMeds.splice(index, 1);
    updateEvent(latestClinicalEvent.id, { prescriptions: newMeds.length > 0 ? newMeds : undefined });
  };

  const handleSaveMedication = (index: number) => {
    if (!latestClinicalEvent) return;
    const newMeds = [...activeMedications];
    const currentMed = newMeds[index];
    const invItem = items.find(i => (currentMed.item_id && i.id === currentMed.item_id) || i.name.toLowerCase() === editedMedication.medication.toLowerCase());
    const effectiveStartDate = editedMedication.start_date || currentMed.start_date || latestClinicalEvent.date;

    let duration = editedMedication.duration_days ? parseInt(editedMedication.duration_days) : undefined;
    if (!duration && invItem) {
      const calc = calculateMedicationDuration(
        invItem, 
        editedMedication.treatment, 
        typeof currentMed.quantity === 'number' ? currentMed.quantity : parseInt(currentMed.quantity || '1') || 1, 
        effectiveStartDate
      );
      if (calc.durationDays) {
        duration = calc.durationDays;
      }
    }

    newMeds[index] = { 
      ...currentMed, 
      medication: editedMedication.medication,
      treatment: editedMedication.treatment,
      duration_days: duration,
      start_date: editedMedication.start_date || undefined
    };
    updateEvent(latestClinicalEvent.id, { prescriptions: newMeds });
    setEditingMedicationIndex(null);
  };
  
  if (!patient) return <div className="p-8 text-center">Paciente não encontrado</div>;

  // Auto-calculated fields for modal
  const isCurrentEventRetroactive = Boolean(eventDate && eventDate < formatLocalDate(new Date()));
  const ageInMonths = differenceInMonths(new Date(), new Date(patient.dob));
  const bmi = (newWeight && newHeight) ? (parseFloat(newWeight) / Math.pow(parseFloat(newHeight) / 100, 2)).toFixed(2) : '--';
  const { zScore, status: calcStatus, criteriaExplanation, stuntingStatus } = calculateZScoreAndStatus(
    parseFloat(newWeight), 
    parseFloat(newHeight), 
    patient.gender, 
    ageInMonths,
    parseFloat(newMuac) || undefined
  );
  const queueAppointment = patient ? atendimentos.find(
    a => a.patient_id === patient.id && a.status !== 'completed' && a.date <= formatLocalDate(new Date())
  ) : undefined;

  const handleSaveEvent = async (e: React.FormEvent, isDischarge: boolean = false) => {
    e.preventDefault();
    
    // Filter out empty prescriptions
    const validPrescriptions = prescriptions.filter(p => (p.item_id && p.item_id !== '') || (p.medication && p.medication.trim() !== '')).map(p => ({
      ...p,
      medication: p.medication.trim(),
      treatment: p.treatment.trim(),
      duration_days: parseInt(p.duration_days) || undefined,
      quantity: parseInt(p.quantity) || undefined,
      start_date: p.start_date || undefined
    }));



    const newEvent: ClinicalEvent = {
      id: `e${Date.now()}`,
      patient_id: patient.id,
      event_type: 'acompanhamento',
      date: eventDate,
      weight: parseFloat(newWeight) || undefined,
      height: parseFloat(newHeight) || undefined,
      muac: parseFloat(newMuac) || undefined,
      head_circumference: parseFloat(newHead) || undefined,
      bmi: parseFloat(bmi as string) || undefined,
      z_score_weight_height: calcStatus !== 'N/A' && zScore !== null ? zScore : undefined,
      nutritional_status: calcStatus !== 'N/A' ? calcStatus : undefined,
      professional: professional || user?.name || 'Profissional',
      prescriptions: validPrescriptions.length > 0 ? validPrescriptions : undefined,
      notes: newNotes,
      return_date: isDischarge ? undefined : (returnDate || (eventDate ? formatLocalDate(addDays(parseLocalDate(eventDate), 14)) : undefined)),
      kit_delivered: selectedKits.length > 0 ? selectedKits : undefined,
      is_discharge: isDischarge,
    };
    
    const todayDate = formatLocalDate(new Date());
    const isRetroactive = Boolean(eventDate && eventDate < todayDate);

    // Only deduct stock from current inventory if attendance is NOT retroactive
    // Retroactive records represent historical distributions and shouldn't distort today's inventory count
    if (!isRetroactive) {
      const originalEvent = editingEventId ? patientEvents.find(e => e.id === editingEventId) : null;
      
      // Only deduct newly added kits during an edit
      const originalKits = originalEvent?.kit_delivered || [];
      const kitsToDeduct = editingEventId 
        ? selectedKits.filter(kitId => !originalKits.includes(kitId))
        : selectedKits;

      if (kitsToDeduct.length > 0) {
        kitsToDeduct.forEach(kitId => deductKitFromInventory(kitId, patient.id));
      }
      
      // Only deduct newly added prescriptions during an edit
      const originalPrescriptions = originalEvent?.prescriptions || [];
      const prescriptionsToDeduct = editingEventId
        ? validPrescriptions.filter(p => !originalPrescriptions.some(op => op.item_id === p.item_id))
        : validPrescriptions;

      if (prescriptionsToDeduct.length > 0) {
        deductPrescriptionsFromInventory(prescriptionsToDeduct, patient.id);
      }
    }

    if (editingEventId) {
      const confirmSave = await confirm({
        title: 'Confirmar Alterações do Atendimento',
        message: 'Tem certeza que deseja salvar as alterações realizadas neste atendimento?',
        confirmText: 'Salvar Alterações',
        cancelText: 'Voltar',
        type: 'warning'
      });
      if (!confirmSave) return;
      updateEvent(editingEventId, newEvent);
    } else {
      addEvent(newEvent);
    }

    // Update patient status if it's a discharge
    if (isDischarge) {
      updatePatient(patient.id, { status: 'Alta' });
      sponsorshipService.handleChildDischarge(patient.id).catch(err =>
        console.warn('Aviso ao processar transição de apadrinhamento na alta:', err)
      );
    } else if (calcStatus !== 'N/A' && !isRetroactive) {
      // Also update status based on latest measurement if not discharge and not a historical record
      updatePatient(patient.id, { status: calcStatus as any });
    }
    
    // Auto-schedule return if set, not discharge, not editing an old event, and date is in future
    const today = formatLocalDate(new Date());
    if (returnDate && !isDischarge && !editingEventId && returnDate > today) {
      agendarAtendimento(patient.id, patient.name, returnDate);
    }

    // Match and conclude appointment from queue if present (either via aptId or direct patient match)
    let concludedFromQueue = false;
    if (!isRetroactive) {
      if (aptId) {
        await concluirAtendimento(aptId);
        concludedFromQueue = true;
      }
      
      // Also match any active appointment in the queue for this patient (e.g. attendant accessed via Crianças > Novo Acompanhamento)
      const matched = await concluirAtendimentosPorPaciente(patient.id);
      if (matched) {
        concludedFromQueue = true;
      }
    }

    // Always ensure the ACS visit for next week is scheduled for new clinical events (if not retroactive or if appropriate)
    if (!editingEventId && !isRetroactive) {
      agendarVisita(patient.id, eventDate);
    }

    if (concludedFromQueue) {
      sendNotification(
        'Evolução Atualizada',
        `O atendimento de ${patient.name} foi finalizado e retirado da fila. Peso registrado: ${newWeight || '--'}kg, Estatura: ${newHeight || '--'}cm. Acesso o portal para ver detalhes.`,
        'success'
      );
    }

    setIsModalOpen(false);
    // Remove query params
    navigate(`/nutrition/patients/${patient.id}`, { replace: true });
    setActiveSessionAptId(null);
    
    setNewWeight(''); setNewHeight(''); setNewMuac(''); setNewHead(''); setNewNotes(''); setReturnDate(formatLocalDate(addDays(new Date(), 14))); setSelectedKits([]); setEventDate(formatLocalDate(new Date()));
    setPrescriptions([{ id: Date.now().toString(), item_id: '', medication: '', treatment: '', duration_days: '', quantity: '', start_date: '' }]);
    setActiveTab('historico');
  };

  const handleToggleKit = (kitId: string) => {
    const isSelected = selectedKits.includes(kitId);
    let newSelectedKits: string[] = [];
    
    if (isSelected) {
      newSelectedKits = selectedKits.filter(id => id !== kitId);
      
      // Auto-remove medications from this kit
      const kit = kits.find(k => k.id === kitId) || matchDefaultKitByIdOrName(kitId);
      if (kit) {
        kit.items.forEach(kitItem => {
          const invItem = items.find(i => i.id === kitItem.item_id) || matchInventoryItem({ itemId: kitItem.item_id, itemName: (kitItem as any).item_name }, items);
          if (invItem) {
            const cat = invItem.category?.toLowerCase() || '';
            const isMedication = cat.includes('medicamento') || cat.includes('remédio') || cat.includes('remedio') || cat.includes('suplemento');
            
            if (isMedication) {
              setPrescriptions(prev => {
                const filtered = prev.filter(p => p.medication.toLowerCase() !== invItem.name.toLowerCase() && p.item_id !== invItem.id);
                if (filtered.length === 0) {
                  return [{ id: '1', item_id: '', medication: '', treatment: '', duration_days: '', quantity: '', start_date: '' }];
                }
                return filtered;
              });
            }
          }
        });
      }
    } else {
      newSelectedKits = [...selectedKits, kitId];
      
      // Auto-add medications from this kit
      const kit = kits.find(k => k.id === kitId) || matchDefaultKitByIdOrName(kitId);
      if (kit) {
        kit.items.forEach(kitItem => {
          const invItem = items.find(i => i.id === kitItem.item_id) || matchInventoryItem({ itemId: kitItem.item_id, itemName: (kitItem as any).item_name }, items);
          if (invItem) {
            const cat = invItem.category?.toLowerCase() || '';
            const isMedication = cat.includes('medicamento') || cat.includes('remédio') || cat.includes('remedio') || cat.includes('suplemento');
            
            if (isMedication) {
              setPrescriptions(prev => {
                const alreadyHas = prev.some(p => p.medication.toLowerCase() === invItem.name.toLowerCase() || (p.item_id && p.item_id === invItem.id));
                if (alreadyHas) return prev;
                
                const cleaned = prev.filter(p => p.medication !== '' || p.treatment !== '');
                return [...cleaned, { 
                  id: Date.now().toString() + Math.random().toString(), 
                  item_id: invItem.id,
                  medication: invItem.name, 
                  treatment: kitItem.dosage || '', 
                  duration_days: '',
                  quantity: kitItem.quantity?.toString() || '1',
                  start_date: ''
                }];
              });
            }
          }
        });
      }
    }
    setSelectedKits(newSelectedKits);
  };
  const handleAddToQueue = () => {
    if (patient) {
      adicionarNaFila(patient.id, patient.name);
      setShowQueueSuccess(true);
      setTimeout(() => setShowQueueSuccess(false), 3000);
    }
  };

  const addPrescription = () => {
    setPrescriptions(prev => [...prev, { id: Date.now().toString(), item_id: '', medication: '', treatment: '', duration_days: '', quantity: '1', start_date: '' }]);
  };

  const removePrescription = (id: string | number) => {
    setPrescriptions(prev => prev.filter(p => p.id !== id.toString()));
  };

  const updatePrescription = (id: string | number, field: 'medication' | 'treatment' | 'duration_days' | 'quantity' | 'item_id' | 'start_date', value: string) => {
    setPrescriptions(prev => prev.map(p => {
      if (p.id !== id.toString()) return p;
      const updated = { ...p, [field]: value };

      if (field === 'item_id') {
        if (value === 'custom') {
          // Keep whatever custom medication name the user might have entered
        } else {
          const item = items.find(i => i.id === value);
          updated.medication = item ? item.name : '';
        }
        if (!updated.quantity || updated.quantity === '0') {
          updated.quantity = '1';
        }
      }

      // Check if we can calculate duration automatically
      const currentItemId = field === 'item_id' ? value : updated.item_id;
      const item = items.find(i => i.id === currentItemId);
      if (item && (item.package_units || item.liquid_volume_ml)) {
        const treat = field === 'treatment' ? value : updated.treatment;
        const qty = parseInt(field === 'quantity' ? value : updated.quantity) || 1;
        const startStr = (field === 'start_date' ? value : updated.start_date) || eventDate;
        const calc = calculateMedicationDuration(item, treat, qty, startStr);
        if (calc.durationDays && (field === 'treatment' || field === 'quantity' || field === 'item_id')) {
          updated.duration_days = calc.durationDays.toString();
        }
      }

      return updated;
    }));
  };

  const openReferralModal = (fromEvent?: { weight?: number, height?: number, zScore?: number, status?: string, professional?: string }) => {
    const w = fromEvent?.weight ?? patientEvents[0]?.weight;
    const h = fromEvent?.height ?? patientEvents[0]?.height;
    const pe = fromEvent?.zScore ?? patientEvents[0]?.z_score_weight_height;
    const st = fromEvent?.status || (patient ? patient.status : 'Adequado');

    setRefProfessional(fromEvent?.professional || user?.name || '');
    setRefWeight(w ? (w * 1000).toString() : '');
    setRefHeight(h ? h.toString() : '');
    setRefPE(pe !== undefined && pe !== null ? pe.toString() : '');
    setRefStatus(st || 'Adequado');
    setIsHospitalized(st === 'Internada' ? 'Sim' : 'Não');
    setHospitalName('');
    setEdema('Não');
    setEdemaLocation('');
    setReferralReason('');
    setOtherReason('');
    setIsReferralModalOpen(true);
  };

  const handleOpenReferralFromEdit = () => {
    const w = newWeight ? parseFloat(newWeight) : undefined;
    const h = newHeight ? parseFloat(newHeight) : undefined;
    const pe = zScore !== null ? zScore : undefined;
    const st = calcStatus !== 'N/A' ? calcStatus : (patient?.status || 'Adequado');

    setIsModalOpen(false);
    openReferralModal({
      weight: w,
      height: h,
      zScore: pe,
      status: st,
      professional: professional || user?.name || ''
    });
  };

  const handlePrintReferral = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    
    const isInternada = isHospitalized === 'Sim' || referralReason === 'Internamento para desnutrição grave';
    const finalStatus = isInternada ? 'Internada' : refStatus;

    const hospitalizationNotes = isInternada
      ? `Internada: Sim${hospitalName ? ` (${hospitalName})` : ''}`
      : 'Internada: Não';

    // Save referral event
    const newEvent: ClinicalEvent = {
      id: `ref${Date.now()}`,
      patient_id: patient.id,
      event_type: 'referral',
      date: formatLocalDate(new Date()),
      notes: `Encaminhamento: ${referralReason}${otherReason ? ' - ' + otherReason : ''}. Edema: ${edema}${edemaLocation ? ' (' + edemaLocation + ')' : ''}. ${hospitalizationNotes}. Status: ${finalStatus}.`,
      weight: refWeight ? parseFloat(refWeight) / 1000 : undefined,
      height: refHeight ? parseFloat(refHeight) : undefined,
      z_score_weight_height: refPE ? parseFloat(refPE) : undefined,
      nutritional_status: finalStatus,
      professional: refProfessional.trim() || user?.name || 'Profissional',
      hospital_referral: true,
    };
    
    addEvent(newEvent);

    updatePatient(patient.id, {
      status: finalStatus as any
    });

    if (isInternada) {
      removerAtendimentosPorPaciente(patient.id);
    }
    
    window.print();
    setIsReferralModalOpen(false);
  };

  const handleConfirmHospitalization = async () => {
    if (!patient) return;
    setIsSavingHospitalization(true);
    try {
      // 1. Update patient status to 'Internada'
      updatePatient(patient.id, { status: 'Internada' });

      // 2. Add clinical event registering the hospitalization
      const notesParts = [];
      if (hospHospitalName) notesParts.push(`Hospital: ${hospHospitalName}`);
      if (hospReason) notesParts.push(`Motivo: ${hospReason}`);
      if (hospNotes) notesParts.push(`Notas: ${hospNotes}`);

      const newEvent: ClinicalEvent = {
        id: `hosp_${Date.now()}`,
        patient_id: patient.id,
        date: hospDate,
        weight: latestWeightEvent?.weight,
        height: latestHeightEvent?.height,
        muac: latestClinicalEvent?.muac,
        nutritional_status: 'Internada',
        notes: `[INTERNAÇÃO HOSPITALAR] ${notesParts.join(' | ')}`,
        event_type: 'referral',
        hospital_referral: true,
        professional: user?.name || 'Profissional',
      };

      addEvent(newEvent);

      // 3. Remove patient from consultation queue / pending appointments
      await removerAtendimentosPorPaciente(patient.id);

      sendNotification(
        'Internação Registrada',
        `${patient.name} foi marcada como Internada e isenta da rotina de consultas ambulatoriais.`,
        'info'
      );

      setIsHospitalizationModalOpen(false);
    } catch (err) {
      console.error('Erro ao registrar internação:', err);
    } finally {
      setIsSavingHospitalization(false);
    }
  };

  const openDischargeModal = () => {
    if (!patient) return;
    setHospDischargeDate(formatLocalDate(new Date()));
    const w = latestWeightEvent?.weight;
    const h = latestHeightEvent?.height;
    let suggestedStatus = 'Adequado';
    if (w && h) {
      const evalRes = evaluateNutritionalStatus({
        weight: Number(w),
        height: Number(h),
        gender: patient.gender,
        ageInMonths: differenceInMonths(new Date(), new Date(patient.dob))
      });
      if (evalRes.status !== 'N/A') suggestedStatus = evalRes.status;
    }
    setHospDischargeStatus(suggestedStatus);
    setHospDischargeReturnDate(formatLocalDate(addDays(new Date(), 7)));
    setHospDischargeWeight(latestWeightEvent?.weight ? String(latestWeightEvent.weight) : '');
    setHospDischargeHeight(latestHeightEvent?.height ? String(latestHeightEvent.height) : '');
    setHospDischargeNotes('');
    setIsDischargeModalOpen(true);
  };

  const handleConfirmDischarge = async () => {
    if (!patient) return;
    setIsSavingDischarge(true);
    try {
      const dischargeWeightNum = hospDischargeWeight ? parseFloat(hospDischargeWeight) : latestWeightEvent?.weight;
      const dischargeHeightNum = hospDischargeHeight ? parseFloat(hospDischargeHeight) : latestHeightEvent?.height;

      // 1. Update patient status to the discharge status
      updatePatient(patient.id, { status: hospDischargeStatus as any });

      // 2. Add clinical event registering hospital discharge
      const newEvent: ClinicalEvent = {
        id: `discharge_${Date.now()}`,
        patient_id: patient.id,
        date: hospDischargeDate,
        weight: dischargeWeightNum,
        height: dischargeHeightNum,
        muac: latestClinicalEvent?.muac,
        nutritional_status: hospDischargeStatus,
        notes: `[ALTA HOSPITALAR] Criança recebeu alta hospitalar e retornou ao acompanhamento ambulatorial. ${hospDischargeNotes ? `Observações: ${hospDischargeNotes}` : ''}`.trim(),
        event_type: 'acompanhamento',
        return_date: hospDischargeReturnDate || undefined,
        professional: user?.name || 'Profissional',
      };

      addEvent(newEvent);

      // 3. Auto-schedule return consultation if return date provided
      const today = formatLocalDate(new Date());
      if (hospDischargeReturnDate && hospDischargeReturnDate >= today) {
        agendarAtendimento(patient.id, patient.name, hospDischargeReturnDate);
      }

      // 4. Schedule home visit
      agendarVisita(patient.id, hospDischargeDate);

      sendNotification(
        'Alta Hospitalar Registrada',
        `${patient.name} recebeu alta hospitalar e retornou ao acompanhamento ambulatorial regular.`,
        'success'
      );

      setIsDischargeModalOpen(false);
    } catch (err) {
      console.error('Erro ao registrar alta hospitalar:', err);
    } finally {
      setIsSavingDischarge(false);
    }
  };

  const handleConfirmReturnToWaitingList = async () => {
    if (!patient) return;
    setIsSubmittingReturnToWaiting(true);
    try {
      // 1. Fetch caregiver phone if available
      let contactPhone = '';
      try {
        const { data: cg } = await supabase
          .from('caregivers')
          .select('phone')
          .eq('child_id', patient.id)
          .maybeSingle();
        if (cg?.phone) contactPhone = cg.phone;
      } catch (e) {
        console.warn('Erro ao buscar telefone do cuidador:', e);
      }

      const regInfo = patient.registration_number ? `ID: ${patient.registration_number}` : `ID: ${patient.id.slice(0, 8)}`;
      const reasonText = returnToWaitingReason.trim() || 'Criança faltosa no programa nutricional.';
      const formattedNotes = `[REINGRESSO - JÁ POSSUI CADASTRO | ${regInfo}] ${reasonText} (Estava passando por atendimento anteriormente).`;

      const childData = {
        name: patient.name,
        dob: patient.dob,
        guardian_name: patient.guardian_name || '',
        address: patient.community || '',
        contact: contactPhone,
        weight: latestWeightEvent?.weight ? String(latestWeightEvent.weight) : '',
        height: latestHeightEvent?.height ? String(latestHeightEvent.height) : '',
        muac: latestMuacEvent?.muac ? String(latestMuacEvent.muac) : '',
        head_circumference: latestHeadEvent?.head_circumference ? String(latestHeadEvent.head_circumference) : '',
        edema: 'Não',
        notes: formattedNotes
      };

      const { error: insertErr } = await supabase.from('waiting_list').insert(childData);
      if (insertErr) {
        throw insertErr;
      }

      // 2. Add clinical event registering the movement to waiting list
      const returnEvent: ClinicalEvent = {
        id: `wait_${Date.now()}`,
        patient_id: patient.id,
        date: formatLocalDate(new Date()),
        event_type: 'observation',
        professional: user?.name || 'Profissional',
        weight: latestWeightEvent?.weight,
        height: latestHeightEvent?.height,
        muac: latestMuacEvent?.muac,
        notes: `[RETORNO À FILA DE ESPERA] Criança movida de volta para a fila de espera por faltas no programa nutricional. ${reasonText}`
      };
      addEvent(returnEvent);

      // 3. Remove patient from today's active attendance queue if present
      await removerAtendimentosPorPaciente(patient.id);

      sendNotification(
        'Fila de Espera',
        `${patient.name} foi movida de volta para a fila de espera por faltas no programa.`,
        'warning'
      );

      setIsInWaitingList(true);
      setIsReturnToWaitingModalOpen(false);
      setShowWaitingListSuccess(true);
      setTimeout(() => setShowWaitingListSuccess(false), 4000);
    } catch (err: any) {
      console.error('Erro ao mover para fila de espera:', err);
      alert('Erro ao mover criança para a fila de espera: ' + (err?.message || 'Tente novamente.'));
    } finally {
      setIsSubmittingReturnToWaiting(false);
    }
  };

  const handleConfirmCloseCare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patient) return;
    if (!closeCareReason.trim()) {
      alert('Por favor, informe a justificativa para o encerramento do atendimento.');
      return;
    }

    const isConfirmed = await confirm({
      title: 'Confirmar Encerramento de Atendimento',
      message: `Tem certeza que deseja encerrar definitivamente o atendimento de ${patient.name}? A criança será movida para o Histórico (Altas & Encerrados).`,
      confirmText: 'Encerrar Atendimento',
      cancelText: 'Cancelar',
      type: 'danger'
    });
    if (!isConfirmed) return;

    setIsSubmittingCloseCare(true);
    try {
      // 1. Update patient status to Encerrado
      await updatePatient(patient.id, { status: 'Encerrado' as any });

      // 2. Add clinical event registering closure with justification
      const closeEvent: ClinicalEvent = {
        id: `close_${Date.now()}`,
        patient_id: patient.id,
        date: closeCareDate,
        event_type: 'observation',
        nutritional_status: 'Encerrado',
        professional: user?.name || 'Profissional',
        weight: latestWeightEvent?.weight,
        height: latestHeightEvent?.height,
        muac: latestMuacEvent?.muac,
        notes: `[ATENDIMENTO ENCERRADO] Justificativa: ${closeCareReason.trim()}`,
      };
      await addEvent(closeEvent);

      // 3. Remove patient from today's attendance queue
      await removerAtendimentosPorPaciente(patient.id);

      // 4. Remove from waiting list if present
      try {
        await supabase.from('waiting_list').delete().ilike('name', patient.name.trim());
        setIsInWaitingList(false);
      } catch (err) {
        console.warn('Erro ao remover da fila de espera:', err);
      }

      sendNotification(
        'Atendimento Encerrado',
        `O atendimento de ${patient.name} foi encerrado com sucesso e transferido para o Histórico.`,
        'info'
      );

      setIsCloseCareModalOpen(false);
      setShowCloseCareSuccess(true);
      setTimeout(() => setShowCloseCareSuccess(false), 4000);
    } catch (err: any) {
      console.error('Erro ao encerrar atendimento:', err);
      alert('Erro ao encerrar atendimento: ' + (err?.message || 'Tente novamente.'));
    } finally {
      setIsSubmittingCloseCare(false);
    }
  };

  const handleReopenCare = async () => {
    if (!patient) return;
    const isConfirmed = await confirm({
      title: 'Reabrir Atendimento',
      message: `Deseja reabrir o atendimento de ${patient.name}? A criança retornará ao acompanhamento ativo regular.`,
      confirmText: 'Reabrir Atendimento',
      cancelText: 'Cancelar',
      type: 'info'
    });
    if (!isConfirmed) return;

    try {
      const w = latestWeightEvent?.weight;
      const h = latestHeightEvent?.height;
      let newStatus: any = 'Adequado';
      if (w && h) {
        const evalRes = evaluateNutritionalStatus({
          weight: Number(w),
          height: Number(h),
          gender: patient.gender,
          ageInMonths: differenceInMonths(new Date(), new Date(patient.dob))
        });
        if (evalRes.status !== 'N/A') newStatus = evalRes.status;
      }

      await updatePatient(patient.id, { status: newStatus });

      const reopenEvent: ClinicalEvent = {
        id: `reopen_${Date.now()}`,
        patient_id: patient.id,
        date: formatLocalDate(new Date()),
        event_type: 'observation',
        nutritional_status: newStatus,
        professional: user?.name || 'Profissional',
        notes: '[ATENDIMENTO REABERTO] Criança reaberta para acompanhamento ativo no projeto.',
      };
      await addEvent(reopenEvent);

      sendNotification(
        'Atendimento Reaberto',
        `${patient.name} foi reaberta para atendimento ativo no projeto.`,
        'success'
      );
    } catch (err) {
      console.error('Erro ao reabrir atendimento:', err);
    }
  };

  const handleSendImpactUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!impactMessage.trim() || !patient) return;

    try {
      await addFeedItem({
        type: 'child',
        source: 'Módulo Nutrição',
        title: `Atualização: ${patient.name}`,
        content: impactMessage.trim(),
        author: user?.name || 'Equipe Nutrição',
        child_id: patient.id,
        child: patient.name,
        img_url: patient.photo_url || undefined,
        status: 'pending' // Requer aprovação do admin antes de ser publicada
      });

      sendNotification(
        'Atualização de Impacto Enviada',
        `A mensagem sobre ${patient.name} foi salva com sucesso e encaminhada para aprovação do Administrador.`,
        'success'
      );
    } catch (err) {
      console.error('Erro ao enviar atualização de impacto:', err);
    }
    
    setIsImpactModalOpen(false);
    setImpactMessage('');
    setShowImpactSuccess(true);
    setTimeout(() => setShowImpactSuccess(false), 3000);
  };

  const generateSuggestions = () => {
    const suggestions = [];
    const lastEvent = patientEvents[0];
    const prevEvent = patientEvents[1];

    if (lastEvent && prevEvent) {
      // Weight progress
      if (lastEvent.weight > prevEvent.weight) {
        const gain = (lastEvent.weight - prevEvent.weight).toFixed(2);
        suggestions.push({
          label: 'Ganho de Peso',
          text: `Vitória! ${patient.name} teve um ótimo progresso e ganhou ${gain}kg desde a última visita. Continua firme no tratamento!`
        });
      }

      // Status improvement
      if (lastEvent.nutritional_status === 'Adequado' && prevEvent.nutritional_status !== 'Adequado') {
        suggestions.push({
          label: 'Recuperação Total',
          text: `Momento de celebração! ${patient.name} atingiu o estado nutricional Adequado hoje. Obrigado a todos que apoiam essa jornada!`
        });
      }
    }

    // General encouragement
    suggestions.push({
      label: 'Saúde Geral',
      text: `${patient.name} passou por consulta hoje e está reagindo muito bem aos suplementos. A família agradece o apoio!`
    });

    return suggestions;
  };

  const suggestions = generateSuggestions();

  return (
    <>
    <div className="space-y-6 pb-12 print:hidden">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to="/nutrition/patients" className="p-2 rounded-xl hover:bg-slate-200 text-slate-500 transition-colors">
          <ArrowLeft size={20} />
        </Link>
        {patient.photo_url ? (
          <img 
            src={patient.photo_url} 
            alt={patient.name} 
            className="w-14 h-14 md:w-16 md:h-16 rounded-2xl object-cover border-2 border-emerald-500/20 shadow-sm shrink-0"
          />
        ) : (
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-emerald-50 border border-emerald-200/60 flex items-center justify-center text-emerald-700 font-black text-xl shadow-xs shrink-0">
            {patient.name.charAt(0)}
          </div>
        )}
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">{patient.name}</h1>
            <StatusBadge status={isPatientHospitalized ? 'Internada' : (latestClinicalEvent?.nutritional_status || patient.status)} />
          </div>
          <p className="text-slate-500 mt-1 flex items-center gap-2 text-sm">
            <span>ID: {patient.registration_number}</span>
            <span>•</span>
            <span>{calculateAge(patient.dob)} ({patient.gender === 'M' ? 'Masculino' : 'Feminino'})</span>
          </p>
        </div>
      </div>

      {/* Hospitalization Notice Banner */}
      {isPatientHospitalized && (
        <div className="bg-purple-50/90 border-2 border-purple-200 rounded-3xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm animate-in fade-in duration-300">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-purple-200">
              <Building2 size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="bg-purple-200 text-purple-900 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-lg">
                  Criança Internada no Hospital
                </span>
                <span className="text-xs text-purple-700 font-semibold hidden sm:inline">Isenta da rotina ambulatorial</span>
              </div>
              <p className="text-sm font-semibold text-purple-950 mt-1">
                A criança encontra-se hospitalizada. As regras de consultas de retorno e presença na fila da clínica estão suspensas temporariamente.
              </p>
            </div>
          </div>
          <button
            onClick={openDischargeModal}
            className="bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-md shadow-purple-200 text-sm shrink-0 active:scale-95 cursor-pointer"
          >
            <CheckCircle2 size={18} />
            Registrar Alta Hospitalar
          </button>
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap gap-3">
        {isObserver ? (
          <button 
            onClick={() => {
              setObservationDate(formatLocalDate(new Date()));
              setObservationProfessional(user?.name || '');
              setObservationNotes('');
              setIsObservationModalOpen(true);
            }}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all shadow-md shadow-indigo-100 text-sm active:scale-95 cursor-pointer"
          >
            <MessageSquare size={18} />
            Adicionar Observação Clínica
          </button>
        ) : (
          <>
            {isPatientHospitalized ? (
              <>
                <button 
                  onClick={openDischargeModal}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-all shadow-md shadow-purple-200 text-sm active:scale-95 cursor-pointer"
                  title="Registrar que a criança recebeu alta hospitalar e retorna ao acompanhamento ambulatorial"
                >
                  <CheckCircle2 size={18} />
                  Registrar Alta Hospitalar
                </button>
                <button 
                  onClick={handleOpenNewFollowup}
                  className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer"
                  title="Abrir novo acompanhamento clínico"
                >
                  <Plus size={18} />
                  Novo Acompanhamento
                </button>
                <div 
                  className="bg-purple-50/70 text-purple-600 border border-purple-200/80 px-4 py-2 rounded-xl font-medium flex items-center gap-2 text-sm select-none" 
                  title="A criança está internada no hospital. As consultas ambulatoriais regulares estão suspensas até a alta hospitalar."
                >
                  <Clock size={18} className="text-purple-500" />
                  <span>Ambulatório Pausado (Internada)</span>
                </div>
              </>
            ) : (
              <>
                <button 
                  onClick={handleOpenNewFollowup}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer"
                >
                  <Plus size={18} />
                  Novo Acompanhamento
                </button>
                <button 
                  onClick={() => {
                    setHospDate(formatLocalDate(new Date()));
                    setHospHospitalName('Hospital Geral');
                    setHospReason('Desnutrição Aguda Grave com complicações clínicas');
                    setHospNotes('');
                    setIsHospitalizationModalOpen(true);
                  }}
                  className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer"
                  title="Registrar que a criança foi internada no hospital"
                >
                  <Building2 size={18} className="text-purple-600" />
                  Registrar Internação
                </button>

                {!atendimentos.find(a => a.patient_id === patient.id && a.status !== 'completed' && a.date === formatLocalDate(new Date())) ? (
                  <button 
                    onClick={handleAddToQueue}
                    className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer"
                  >
                    <Clock size={18} className="text-emerald-600" />
                    Colocar na Fila
                  </button>
                ) : (
                  <div className="bg-slate-100 text-slate-500 border border-slate-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 text-sm">
                    <CheckCircle2 size={18} className="text-slate-400" />
                    Já está na Fila
                  </div>
                )}
              </>
            )}

            <button 
              onClick={openReferralModal}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer"
            >
              <FileText size={18} />
              Gerar Encaminhamento
            </button>
            <button 
              onClick={() => setIsImpactModalOpen(true)}
              className="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer"
            >
              <Heart size={18} className="fill-amber-600" />
              Enviar Atualização de Impacto
            </button>

                {!isInWaitingList ? (
                  <button 
                    onClick={() => {
                      setReturnToWaitingReason('Criança faltosa no programa nutricional. Já possui cadastro ativo e estava em atendimento ambulatorial.');
                      setIsReturnToWaitingModalOpen(true);
                    }}
                    className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm active:scale-95 cursor-pointer"
                    title="Mover criança de volta para a fila de espera por faltas no programa"
                  >
                    <RotateCcw size={18} className="text-amber-600" />
                    Voltar para a Fila de espera
                  </button>
                ) : (
                  <Link
                    to="/nutrition/waiting-list"
                    className="bg-amber-50/80 hover:bg-amber-100 text-amber-800 border border-amber-300 px-4 py-2 rounded-xl font-medium flex items-center gap-2 text-sm transition-colors shadow-sm"
                    title="A criança já está registrada na fila de espera. Clique para abrir a Fila de Espera."
                  >
                    <CheckCircle2 size={18} className="text-amber-600" />
                    Na Fila de Espera
                  </Link>
                )}

                {!isPatientClosed ? (
                  <button 
                    onClick={() => {
                      setCloseCareReason('');
                      setCloseCareDate(formatLocalDate(new Date()));
                      setIsCloseCareModalOpen(true);
                    }}
                    className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm active:scale-95 cursor-pointer"
                    title="Encerrar o atendimento da criança no projeto com justificativa"
                  >
                    <UserX size={18} className="text-rose-600" />
                    Encerrar Atendimento
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="bg-rose-50/70 text-rose-700 border border-rose-200 px-4 py-2 rounded-xl font-medium flex items-center gap-2 text-sm shadow-xs">
                      <UserX size={18} className="text-rose-600" />
                      Atendimento Encerrado
                    </div>
                    <button
                      onClick={handleReopenCare}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                      title="Reabrir atendimento ativo desta criança"
                    >
                      Reabrir
                    </button>
                  </div>
                )}
              </>
            )}

        <button
          onClick={handleExportPdf}
          disabled={isExportingPdf}
          className="bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-4 py-2 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-sm text-sm cursor-pointer active:scale-95"
          title="Exportar histórico clínico completo da criança com informações e gráficos em PDF"
        >
          {isExportingPdf ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
          {isExportingPdf ? 'Gerando PDF...' : 'Exportar Histórico (PDF)'}
        </button>

        {showImpactSuccess && (
          <div className="bg-emerald-500 text-white px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest flex items-center gap-2 animate-in slide-in-from-right-4 duration-300 shadow-lg shadow-emerald-500/20">
            <CheckCircle2 size={16} /> Enviado para Aprovação!
          </div>
        )}

        {showQueueSuccess && (
          <div className="bg-emerald-500 text-white px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest flex items-center gap-2 animate-in slide-in-from-right-4 duration-300 shadow-lg shadow-emerald-500/20">
            <Clock size={16} /> Adicionado à Fila!
          </div>
        )}

        {showWaitingListSuccess && (
          <div className="bg-amber-500 text-white px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest flex items-center gap-2 animate-in slide-in-from-right-4 duration-300 shadow-lg shadow-amber-500/20">
            <RotateCcw size={16} /> Enviada para a Fila de Espera!
          </div>
        )}

        {showCloseCareSuccess && (
          <div className="bg-rose-500 text-white px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest flex items-center gap-2 animate-in slide-in-from-right-4 duration-300 shadow-lg shadow-rose-500/20">
            <UserX size={16} /> Atendimento Encerrado!
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="flex border-b border-slate-100 overflow-x-auto hide-scrollbar">
          <TabButton active={activeTab === 'resumo'} onClick={() => setActiveTab('resumo')} icon={Activity}>Resumo & Gráficos</TabButton>
          <TabButton active={activeTab === 'historico'} onClick={() => setActiveTab('historico')} icon={Calendar}>Histórico Clínico</TabButton>
          <TabButton active={activeTab === 'ficha'} onClick={() => setActiveTab('ficha')} icon={User}>Ficha da Criança</TabButton>
        </div>

        <div className="p-6">
          {activeTab === 'resumo' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Weight size={14} className="text-emerald-500"/> Último Peso
                  </p>
                  <p className="text-3xl font-black text-slate-900">
                    {latestWeightEvent?.weight ? `${latestWeightEvent.weight} kg` : '--'}
                  </p>
                  {latestWeightEvent && (
                    <p className="text-[10px] font-bold text-emerald-600 mt-2 bg-emerald-50 inline-block px-2 py-0.5 rounded-lg">
                      Medido em {parseLocalDate(latestWeightEvent.date).toLocaleDateString('pt-BR')} ({calculateAge(patient.dob, latestWeightEvent.date)})
                    </p>
                  )}
                </div>

                <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Activity size={14} className="text-blue-500"/> Última Estatura
                  </p>
                  <p className="text-3xl font-black text-slate-900">
                    {latestHeightEvent?.height ? `${latestHeightEvent.height} cm` : '--'}
                  </p>
                  {latestHeightEvent && (
                    <p className="text-[10px] font-bold text-blue-600 mt-2 bg-blue-50 inline-block px-2 py-0.5 rounded-lg">
                      Em {parseLocalDate(latestHeightEvent.date).toLocaleDateString('pt-BR')} ({calculateAge(patient.dob, latestHeightEvent.date)})
                    </p>
                  )}
                </div>

                <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Activity size={14} className="text-amber-500"/> PB (Braquial)
                  </p>
                  <p className="text-3xl font-black text-slate-900">
                    {latestMuacEvent?.muac ? `${latestMuacEvent.muac} cm` : '--'}
                  </p>
                  {latestMuacEvent?.muac && (
                    <p className="text-[10px] font-bold text-amber-600 mt-2 bg-amber-50 inline-block px-2 py-0.5 rounded-lg">
                      Zona: {latestMuacEvent.muac > 12.5 ? 'Verde' : latestMuacEvent.muac > 11.5 ? 'Amarela' : 'Vermelha'}
                    </p>
                  )}
                </div>

                <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Activity size={14} className="text-purple-500"/> P. Craniano
                  </p>
                  <p className="text-3xl font-black text-slate-900">
                    {latestHeadEvent?.head_circumference ? `${latestHeadEvent.head_circumference} cm` : '--'}
                  </p>
                  {latestHeadEvent && (
                    <p className="text-[10px] font-bold text-slate-400 mt-2">
                      Medido em {parseLocalDate(latestHeadEvent.date).toLocaleDateString('pt-BR')} ({calculateAge(patient.dob, latestHeadEvent.date)})
                    </p>
                  )}
                </div>
              </div>

              {/* Active Nutrition Kits & Products Section */}
              <div className="bg-amber-50/40 rounded-[2.5rem] p-8 border border-amber-200/60 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                  <div>
                    <h3 className="text-sm font-black text-amber-900 uppercase tracking-widest flex items-center gap-2">
                      <Package size={18} className="text-amber-600" />
                      Kits & Produtos Nutricionais Ativos (Alimentação da Criança)
                    </h3>
                    <p className="text-xs text-amber-800/80 mt-1">
                      Insumos, alimentos terapêuticos e kits de entrega vinculados aos atendimentos da criança.
                    </p>
                  </div>
                  {activeKitProducts.length > 0 && (
                    <span className="text-xs font-black text-amber-900 bg-amber-100/80 px-3 py-1 rounded-xl border border-amber-200 w-fit">
                      {activeKitProducts.length} {activeKitProducts.length === 1 ? 'produto ativo' : 'produtos ativos'}
                    </span>
                  )}
                </div>

                {activeKitProducts.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {activeKitProducts.map((prod, idx) => (
                      <div key={idx} className="bg-white p-5 rounded-2xl border border-amber-100/90 flex flex-col hover:shadow-md transition-all group">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded-md truncate max-w-[180px]">
                            {prod.kitName}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {prod.category}
                          </span>
                        </div>

                        <h4 className="text-sm font-black text-slate-900 line-clamp-2 mt-1">
                          {prod.itemName}
                        </h4>

                        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-xs text-slate-500 font-medium">Quantidade no Kit:</span>
                          <span className="text-xs font-black text-amber-900 bg-amber-100/70 px-2.5 py-1 rounded-lg">
                            {prod.quantity} {prod.unit}
                          </span>
                        </div>

                        {prod.dosage && (
                          <div className="mt-2 text-[11px] text-slate-600 bg-slate-50 rounded-lg p-2 border border-slate-100 italic">
                            {prod.dosage}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-white/70 border border-amber-200/60 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center">
                    <Package size={28} className="text-amber-400 mb-2" />
                    <p className="text-sm font-bold text-slate-700">Nenhum kit nutricional registrado no último atendimento</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-md">
                      Ao realizar uma consulta ou acompanhamento, selecione os kits correspondentes (Cesta Básica, 0-6m, 6-24m, HIV) para que os produtos fiquem listados aqui.
                    </p>
                  </div>
                )}
              </div>

              {/* Active Medications Section */}
              <div className="bg-emerald-50/30 rounded-[2.5rem] p-8 border border-emerald-100/50 shadow-sm">
                <h3 className="text-sm font-black text-emerald-800 uppercase tracking-widest flex items-center gap-2 mb-6">
                  <BriefcaseMedical size={18} className="text-emerald-600" />
                  Medicamentos e Suplementos Ativos
                </h3>
                {activeMedications.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {activeMedications.map((p, i) => {
                      const invItem = items.find(it => (p.item_id && it.id === p.item_id) || it.name.toLowerCase() === p.medication.toLowerCase());
                      const qty = typeof p.quantity === 'number' ? p.quantity : parseInt(p.quantity || '1') || 1;
                      const effectiveStartDateStr = p.start_date || latestClinicalEvent.date;
                      const calc = calculateMedicationDuration(invItem, p.treatment, qty, effectiveStartDateStr);
                      const durationDays = p.duration_days || calc.durationDays;

                      return (
                      <div key={i} className="bg-white p-5 rounded-2xl border border-emerald-100 flex flex-col group hover:shadow-md transition-all">
                        {editingMedicationIndex === i ? (
                          <div className="flex flex-col h-full">
                            <div className="flex justify-between items-center mb-3">
                              <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Editando Medicação</span>
                            </div>
                            <input
                              type="text"
                              value={editedMedication.medication}
                              onChange={e => setEditedMedication(prev => ({ ...prev, medication: e.target.value }))}
                              className="w-full text-sm font-black text-slate-800 mb-2 border-b-2 border-slate-200 focus:border-emerald-500 outline-none pb-1 bg-transparent"
                              placeholder="Nome da Medicação"
                            />
                            <textarea
                              value={editedMedication.treatment}
                              onChange={e => setEditedMedication(prev => ({ ...prev, treatment: e.target.value }))}
                              className="w-full text-xs font-medium text-slate-600 leading-relaxed mb-3 border-b-2 border-slate-200 focus:border-emerald-500 outline-none pb-1 bg-transparent resize-none"
                              placeholder="Posologia (ex: 1 comp 2x ao dia ou 5ml 2x ao dia)"
                              rows={2}
                            />
                            <div className="flex flex-wrap gap-3 items-center mb-4">
                              <div className="flex gap-1.5 items-center">
                                <span className="text-xs font-bold text-slate-500">Duração (Dias):</span>
                                <input
                                  type="number"
                                  value={editedMedication.duration_days || ''}
                                  onChange={e => setEditedMedication(prev => ({ ...prev, duration_days: e.target.value }))}
                                  className="w-16 text-center text-sm font-bold border-b-2 border-slate-200 focus:border-emerald-500 outline-none bg-transparent"
                                  placeholder="--"
                                />
                              </div>
                              <div className="flex gap-1.5 items-center">
                                <span className="text-xs font-bold text-slate-500">Início do Uso:</span>
                                <input
                                  type="date"
                                  value={editedMedication.start_date || latestClinicalEvent.date}
                                  onChange={e => setEditedMedication(prev => ({ ...prev, start_date: e.target.value }))}
                                  className="text-xs font-bold text-slate-700 border-b-2 border-slate-200 focus:border-emerald-500 outline-none bg-transparent"
                                />
                              </div>
                            </div>
                            <div className="mt-auto flex justify-end gap-2 pt-3 border-t border-slate-100">
                              <button onClick={() => setEditingMedicationIndex(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer">
                                <X size={16} />
                              </button>
                              <button onClick={() => handleSaveMedication(i)} className="p-1.5 text-emerald-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer">
                                <Save size={16} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-between mb-3 gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest bg-emerald-50 px-2 py-0.5 rounded-lg">
                                  Prescrito em {parseLocalDate(latestClinicalEvent.date).toLocaleDateString('pt-BR')}
                                </span>
                                {p.start_date && p.start_date !== latestClinicalEvent.date && (
                                  <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-lg">
                                    Início: {parseLocalDate(p.start_date).toLocaleDateString('pt-BR')}
                                  </span>
                                )}
                              </div>
                              {!isObserver && (
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                  <button onClick={() => {
                                    setEditingMedicationIndex(i);
                                    setEditedMedication({ 
                                      medication: p.medication, 
                                      treatment: p.treatment,
                                      duration_days: (p.duration_days || calc.durationDays)?.toString() || '',
                                      start_date: p.start_date || latestClinicalEvent.date
                                    });
                                  }} className="p-1 text-slate-400 hover:text-emerald-600 transition-colors cursor-pointer" title="Editar medicação">
                                    <Edit2 size={14} />
                                  </button>
                                  <button onClick={() => handleDeleteMedication(i)} className="p-1 text-slate-400 hover:text-red-500 transition-colors cursor-pointer" title="Remover medicação">
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              )}
                            </div>
                            
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <p className="text-sm font-black text-slate-800">{p.medication}</p>
                              {invItem?.dosage_form === 'comprimido' && invItem.package_units ? (
                                <span className="inline-flex items-center text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded-md">
                                  💊 {invItem.package_units} comp/cx
                                </span>
                              ) : invItem?.dosage_form === 'liquido' && invItem.liquid_volume_ml ? (
                                <span className="inline-flex items-center text-[10px] font-bold text-cyan-700 bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 rounded-md">
                                  🧴 {invItem.liquid_volume_ml} ml/frasco
                                </span>
                              ) : null}
                            </div>

                            <p className="text-xs text-slate-500 font-medium leading-relaxed mb-4">{p.treatment || 'Posologia não informada'}</p>
                            
                            {durationDays ? (() => {
                              const startDate = parseLocalDate(effectiveStartDateStr);
                              const today = new Date();
                              today.setHours(12, 0, 0, 0);
                              const diffFromStart = differenceInDays(today, startDate);
                              const hasStarted = diffFromStart >= 0;
                              // Conta a partir do próprio dia de início/entrega (dia 1 = dia de início)
                              const daysTaken = hasStarted ? diffFromStart + 1 : 0;
                              const endDate = calc.renewalDate || addDays(startDate, durationDays);
                              const daysRemaining = differenceInDays(endDate, today);
                              const isFinished = hasStarted && daysRemaining <= 0;
                              const isDueSoon = hasStarted && !isFinished && daysRemaining <= 3;
                              const packageLabel = calc.packageLabel || 'caixa';

                              return (
                                <div className="mt-auto space-y-2.5 border-t border-slate-100 pt-3">
                                  {/* Replenishment status / Next Box Badge */}
                                  <div className={cn(
                                    "p-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-1.5",
                                    !hasStarted
                                      ? "bg-sky-50 border border-sky-200 text-sky-800"
                                      : isFinished
                                      ? "bg-rose-50 border border-rose-200 text-rose-800"
                                      : isDueSoon
                                      ? "bg-amber-50 border border-amber-200 text-amber-800"
                                      : "bg-emerald-50/80 border border-emerald-200/70 text-emerald-800"
                                  )}>
                                    <div className="flex items-center gap-1.5 truncate">
                                      <Clock size={13} className={cn("shrink-0", !hasStarted ? "text-sky-500" : isFinished ? "text-rose-500" : isDueSoon ? "text-amber-500" : "text-emerald-500")} />
                                      <span className="truncate">
                                        {!hasStarted
                                          ? `Inicia em ${startDate.toLocaleDateString('pt-BR')}`
                                          : isFinished 
                                          ? `Reposição Vencida (${endDate.toLocaleDateString('pt-BR')})` 
                                          : isDueSoon 
                                          ? `Repor em ${daysRemaining} ${daysRemaining === 1 ? 'dia' : 'dias'}` 
                                          : `Próxima ${packageLabel}: ${endDate.toLocaleDateString('pt-BR')}`}
                                      </span>
                                    </div>
                                    <span className={cn(
                                      "text-[9px] uppercase font-black px-1.5 py-0.5 rounded shrink-0",
                                      !hasStarted ? "bg-sky-200 text-sky-900" : isFinished ? "bg-rose-200 text-rose-900" : isDueSoon ? "bg-amber-200 text-amber-900" : "bg-emerald-200 text-emerald-900"
                                    )}>
                                      {!hasStarted ? 'Agendado' : isFinished ? 'Entregar Nova' : isDueSoon ? 'Atenção' : 'No Prazo'}
                                    </span>
                                  </div>

                                  <div className="flex justify-between items-center text-[11px] uppercase tracking-wider">
                                    <span className="font-bold text-slate-500">Progresso</span>
                                    <span className={cn("font-black", !hasStarted ? "text-sky-600" : isFinished ? "text-rose-600" : "text-emerald-600")}>
                                      {Math.min(daysTaken, durationDays)} / {durationDays} dias
                                    </span>
                                  </div>
                                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div 
                                      className={cn("h-full rounded-full transition-all", !hasStarted ? "bg-sky-400" : isFinished ? "bg-rose-500" : isDueSoon ? "bg-amber-500" : "bg-emerald-500")}
                                      style={{ width: `${Math.min((daysTaken / durationDays) * 100, 100)}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })() : (
                              <div className="mt-auto space-y-2 border-t border-slate-100 pt-3 flex items-center justify-between">
                                 <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Uso Contínuo / Sem Prazo</p>
                                 <Sparkles size={14} className="text-emerald-400 opacity-50" />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-white/60 border border-emerald-100/50 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center">
                    <BriefcaseMedical size={24} className="text-emerald-300/50 mb-3" />
                    <p className="text-sm font-bold text-slate-500">Nenhum medicamento ativo</p>
                    <p className="text-xs text-slate-400 mt-1">A criança não possui indicações de uso no momento.</p>
                  </div>
                )}
              </div>

              <div className="space-y-6">
                <GrowthCharts patient={patient} events={patientEvents} />
                
                {/* Simplified Evolution Table beneath charts */}
                <div className="mt-8 space-y-4">
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                    <div className="w-1 h-4 bg-emerald-500 rounded-full"></div>
                    Dados das medições
                  </h3>
                  <div className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50/50 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                            <th className="p-5">Data</th>
                            <th className="p-5 text-center">Peso (kg)</th>
                            <th className="p-5 text-center">Est. (cm)</th>
                            <th className="p-5 text-center">PB (cm)</th>
                            <th className="p-5 text-center">PC (cm)</th>
                            <th className="p-5 text-center">P/E (Z)</th>
                            <th className="p-5">Status</th>
                            <th className="p-5 text-right">Profissional</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {patientEvents.filter(e => e.event_type !== 'acs_visit').map((event) => (
                            <tr key={event.id} className="hover:bg-slate-50/50 transition-colors">
                              <td className="p-5 text-xs font-bold text-slate-600">
                                {parseLocalDate(event.date).toLocaleDateString()}
                              </td>
                              <td className="p-5 text-center text-sm font-black text-slate-900">
                                {event.weight || '--'}
                              </td>
                              <td className="p-5 text-center text-sm font-bold text-slate-700">
                                {event.height || '--'}
                              </td>
                              <td className="p-5 text-center text-sm font-bold text-slate-700">
                                {event.muac || '--'}
                              </td>
                              <td className="p-5 text-center text-sm font-bold text-slate-700">
                                {event.head_circumference || '--'}
                              </td>
                              <td className="p-5 text-center text-sm">
                                 <span className={cn(
                                   "font-black",
                                   event.z_score_weight_height && event.z_score_weight_height < -2 ? "text-red-500" : 
                                   event.z_score_weight_height && event.z_score_weight_height < -1 ? "text-amber-500" : "text-emerald-500"
                                 )}>
                                   {event.z_score_weight_height !== undefined ? event.z_score_weight_height : '--'}
                                 </span>
                              </td>
                              <td className="p-5">
                                {event.nutritional_status && <StatusBadge status={event.nutritional_status} />}
                              </td>
                              <td className="p-5 text-right text-xs font-bold text-slate-500">
                                {formatProfessionalName(event.professional)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'ficha' && (
            <PatientProfile patientId={patient.id} />
          )}

          {activeTab === 'historico' && (
            <div className="space-y-8 animate-in slide-in-from-bottom-2 duration-500">
              {/* Summary Table for Quick Evolution Check */}
              <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden shadow-sm">
                <div className="p-4 bg-slate-50/50 border-b border-slate-100 flex justify-between items-center">
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Tabela de Evolução</h3>
                  <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold">Resumo Clínico</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/30 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100">
                        <th className="p-4">Data</th>
                        <th className="p-4 text-center">Peso (kg)</th>
                        <th className="p-4 text-center">Est. (cm)</th>
                        <th className="p-4 text-center">PB (cm)</th>
                        <th className="p-4 text-center">PC (cm)</th>
                        <th className="p-4 text-center">P/E (Z)</th>
                        <th className="p-4">Status</th>
                        <th className="p-4 text-center">Visita Domiciliar</th>
                        {!isObserver && <th className="p-4 text-center">Ações</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {patientEvents.filter(e => e.event_type !== 'acs_visit' && e.event_type !== 'observation').map((event) => {
                        const relatedVisit = getVisitForEvent(event.date);
                        return (
                          <tr key={event.id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="p-4 text-xs font-medium text-slate-600">
                              {parseLocalDate(event.date).toLocaleDateString()}
                            </td>
                            <td className="p-4 text-center text-sm font-bold text-slate-900">
                              {event.weight || '--'}
                            </td>
                            <td className="p-4 text-center text-sm font-semibold text-slate-700">
                              {event.height || '--'}
                            </td>
                            <td className="p-4 text-center text-sm font-semibold text-slate-700">
                              {event.muac || '--'}
                            </td>
                            <td className="p-4 text-center text-sm font-semibold text-slate-700">
                              {event.head_circumference || '--'}
                            </td>
                            <td className="p-4 text-center text-sm">
                               <span className={cn(
                                 "font-bold",
                                 event.z_score_weight_height && event.z_score_weight_height < -2 ? "text-red-500" : 
                                 event.z_score_weight_height && event.z_score_weight_height < -1 ? "text-amber-500" : "text-emerald-500"
                               )}>
                                 {event.z_score_weight_height !== undefined ? event.z_score_weight_height : '--'}
                               </span>
                            </td>
                            <td className="p-4">
                              {event.nutritional_status && <StatusBadge status={event.nutritional_status} />}
                            </td>
                            <td className="p-4 text-center">
                              {relatedVisit ? (
                                relatedVisit.status === 'completed' ? (
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
                                      Visitada ({parseLocalDate(relatedVisit.date).toLocaleDateString('pt-BR')})
                                    </span>
                                    {relatedVisit.observations && (
                                      <span className="text-[9px] text-slate-400 font-medium max-w-[140px] truncate" title={relatedVisit.observations}>
                                        {relatedVisit.observations}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                      <Clock size={12} className="text-amber-600 shrink-0" />
                                      Na Fila ({parseLocalDate(relatedVisit.date).toLocaleDateString('pt-BR')})
                                    </span>
                                    <span className="text-[9px] text-amber-600/80 font-bold uppercase tracking-tight">
                                      Semana seguinte
                                    </span>
                                  </div>
                                )
                              ) : (
                                <div className="flex flex-col items-center gap-1">
                                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                                    Não visitada
                                  </span>
                                  {!isObserver && (
                                    <button
                                      onClick={async () => {
                                        const success = await agendarVisita(patient.id, event.date);
                                        if (success) {
                                          sendNotification(
                                            'Visita Agendada',
                                            `A visita de ${patient.name} foi colocada na fila para a semana seguinte (${parseLocalDate(formatLocalDate(addDays(parseLocalDate(event.date), 7))).toLocaleDateString('pt-BR')}).`,
                                            'success'
                                          );
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-all shadow-xs hover:scale-105 active:scale-95 cursor-pointer"
                                      title="Colocar na fila de visitas domiciliares"
                                    >
                                      <Plus size={11} />
                                      Colocar na Fila
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                            {!isObserver && (
                              <td className="p-4 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => handleEditPastEvent(event)}
                                    className="text-[10px] font-black uppercase tracking-widest text-emerald-600 hover:bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-100 transition-all cursor-pointer"
                                    title="Editar atendimento"
                                  >
                                    Editar
                                  </button>
                                  <button
                                    onClick={() => openReferralModal({
                                      weight: event.weight,
                                      height: event.height,
                                      zScore: event.z_score_weight_height,
                                      status: event.nutritional_status || patient.status,
                                      professional: event.professional
                                    })}
                                    className="text-[10px] font-black uppercase tracking-widest text-amber-700 hover:bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200 transition-all cursor-pointer flex items-center gap-1"
                                    title="Fazer encaminhamento deste atendimento"
                                  >
                                    <FileText size={11} />
                                    Encaminhar
                                  </button>
                                  <button
                                    onClick={() => handleDeleteEvent(event.id, event.date)}
                                    className="text-[10px] font-black uppercase tracking-widest text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-100 transition-all cursor-pointer flex items-center gap-1"
                                    title="Excluir atendimento"
                                  >
                                    <Trash2 size={11} />
                                    Excluir
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-6">
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-widest flex items-center gap-2">
                  <div className="w-1 h-4 bg-emerald-500 rounded-full"></div>
                  Linha do Tempo Detalhada
                </h3>
                <div className="relative border-l-2 border-slate-100 ml-4 space-y-8 pb-4">
                  {patientEvents.map((event, idx) => {
                    const isDischargeHospEvent = event.notes?.includes('[ALTA HOSPITALAR]');
                    const isHospEvent = event.notes?.includes('[INTERNAÇÃO HOSPITALAR]') || (event.notes?.includes('Internada: Sim') && event.event_type === 'referral');

                    return (
                      <div key={event.id} className="relative pl-8 group">
                        {/* Timeline Dot */}
                        <div className={cn(
                          "absolute -left-[11px] top-1 w-5 h-5 rounded-full border-4 border-white flex items-center justify-center shadow-sm z-10 transition-transform group-hover:scale-110",
                          isDischargeHospEvent ? 'bg-emerald-600' :
                          isHospEvent ? 'bg-purple-600' :
                          event.event_type === 'initial' ? 'bg-blue-500' :
                          event.event_type === 'acompanhamento' ? 'bg-emerald-500' :
                          event.event_type === 'acs_visit' ? 'bg-amber-500' : 
                          event.event_type === 'observation' ? 'bg-indigo-500' : 'bg-slate-500'
                        )}></div>
                        
                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                            <div className="flex items-center gap-3">
                              <span className="font-bold text-slate-900 capitalize text-lg">
                                {isDischargeHospEvent ? 'Alta Hospitalar' :
                                 isHospEvent ? 'Internação Hospitalar' :
                                 event.event_type === 'initial' ? 'Avaliação Inicial' : 
                                 event.event_type === 'acompanhamento' ? 'Acompanhamento Clínico' :
                                 event.event_type === 'acs_visit' ? 'Visita ACS' : 
                                 event.event_type === 'observation' ? 'Observação Clínica / Parecer' : 'Retorno'}
                              </span>
                              {isDischargeHospEvent && (
                                <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-lg flex items-center gap-1">
                                  <CheckCircle2 size={12} /> Retorno do Hospital
                                </span>
                              )}
                              {isHospEvent && (
                                <span className="text-[10px] font-black uppercase tracking-wider bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-lg flex items-center gap-1">
                                  <Building2 size={12} /> Hospital
                                </span>
                              )}
                              {event.event_type === 'observation' && (
                                <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-lg">
                                  Observador
                                </span>
                              )}
                              {event.nutritional_status && <StatusBadge status={event.nutritional_status} />}
                            </div>
                          <div className="flex items-center gap-3 text-xs text-slate-400 font-medium">
                            <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg"><Clock size={12}/> {parseLocalDate(event.date).toLocaleDateString()}</span>
                            <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-lg"><User size={12}/> {formatProfessionalName(event.professional)}</span>
                            {event.event_type !== 'acs_visit' && event.event_type !== 'observation' && !isObserver && (
                              <div className="flex items-center gap-1.5 ml-2">
                                <button
                                  onClick={() => handleEditPastEvent(event)}
                                  className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-600 hover:bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-100 transition-all cursor-pointer"
                                  title="Editar atendimento"
                                >
                                  Editar
                                </button>
                                <button
                                  onClick={() => openReferralModal({
                                    weight: event.weight,
                                    height: event.height,
                                    zScore: event.z_score_weight_height,
                                    status: event.nutritional_status || patient.status,
                                    professional: event.professional
                                  })}
                                  className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-700 hover:bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 transition-all cursor-pointer"
                                  title="Fazer encaminhamento deste atendimento"
                                >
                                  <FileText size={11} />
                                  Encaminhar
                                </button>
                                <button
                                  onClick={() => handleDeleteEvent(event.id, event.date)}
                                  className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-rose-600 hover:bg-rose-50 px-2 py-1 rounded-lg border border-rose-100 transition-all cursor-pointer"
                                  title="Excluir atendimento"
                                >
                                  <Trash2 size={11} />
                                  Excluir
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {event.notes && (
                          <div className={cn(
                            "p-4 rounded-xl border mb-4",
                            event.event_type === 'observation' ? "bg-indigo-50/50 border-indigo-100 text-slate-700" : "bg-slate-50/50 border-slate-100 text-slate-600"
                          )}>
                            <p className="text-sm font-medium leading-relaxed">"{event.notes}"</p>
                          </div>
                        )}

                        {event.return_date && (
                          <div className="mb-4 bg-amber-50/50 border border-amber-100 p-3 rounded-xl flex items-center gap-2 text-xs text-amber-800">
                            <Calendar size={14} className="text-amber-600 shadow-sm" />
                            <span className="font-bold uppercase tracking-tight">Retorno agendado:</span> 
                            <span className="font-semibold">{parseLocalDate(event.return_date).toLocaleDateString('pt-BR')}</span>
                          </div>
                        )}

                        {event.kit_delivered && event.kit_delivered.length > 0 && (
                          <div className="space-y-2.5 mb-4">
                            {event.kit_delivered.map((kitId, kIdx) => {
                              const kit = kits.find(k => k.id === kitId) || matchDefaultKitByIdOrName(kitId);
                              const kitName = kit?.name || 'Kit de Nutrição';
                              const kitItemsList = kit?.items || [];

                              return (
                                <div key={kIdx} className="p-3.5 bg-gradient-to-r from-orange-50/90 via-amber-50/50 to-orange-50/30 rounded-2xl border border-orange-200/80 shadow-xs">
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                      <div className="w-7 h-7 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-xs">
                                        <Package size={14} />
                                      </div>
                                      <div>
                                        <span className="text-[10px] font-black uppercase tracking-wider text-orange-600 block">Kit Entregue</span>
                                        <span className="text-sm font-bold text-slate-900">{kitName}</span>
                                      </div>
                                    </div>
                                    {kitItemsList.length > 0 && (
                                      <span className="text-[10px] font-black text-orange-700 bg-white/90 border border-orange-200 px-2 py-0.5 rounded-md shadow-2xs">
                                        {kitItemsList.length} {kitItemsList.length === 1 ? 'produto' : 'produtos'}
                                      </span>
                                    )}
                                  </div>

                                  {kitItemsList.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 pt-2 border-t border-orange-100">
                                      {kitItemsList.map((ki, kiIdx) => {
                                        const invItem = items.find(i => i.id === ki.item_id) || matchInventoryItem({ itemId: ki.item_id, itemName: (ki as any).item_name }, items);
                                        const prodName = invItem?.name || (ki as any).item_name || 'Insumo';
                                        const prodUnit = invItem?.unit || 'un';

                                        return (
                                          <div key={kiIdx} className="flex items-center justify-between gap-1.5 bg-white/95 border border-orange-100/90 rounded-xl px-2.5 py-1.5 text-xs shadow-2xs">
                                            <span className="font-semibold text-slate-800 truncate" title={prodName}>
                                              {prodName}
                                            </span>
                                            <span className="font-black text-orange-800 bg-orange-100/80 px-2 py-0.5 rounded text-[11px] shrink-0">
                                              {ki.quantity} {prodUnit}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <p className="text-[11px] text-orange-700 italic mt-1">Produtos registrados no kit de distribuição.</p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Measurements Grid - Refactored as a mini-table or clean grid */}
                        {(event.weight || event.height || event.muac || event.head_circumference) && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50/30 rounded-xl border border-slate-50">
                            {event.weight && (
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Peso</span>
                                <span className="text-base font-bold text-slate-900">{event.weight} <small className="text-[10px] text-slate-400 font-normal">kg</small></span>
                              </div>
                            )}
                            {event.height && (
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Estatura</span>
                                <span className="text-base font-bold text-slate-900">{event.height} <small className="text-[10px] text-slate-400 font-normal">cm</small></span>
                              </div>
                            )}
                            {event.muac && (
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">P. Braquial</span>
                                <span className="text-base font-bold text-slate-900">{event.muac} <small className="text-[10px] text-slate-400 font-normal">cm</small></span>
                              </div>
                            )}
                            {event.head_circumference && (
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">P. Cefálico</span>
                                <span className="text-base font-bold text-slate-900">{event.head_circumference} <small className="text-[10px] text-slate-400 font-normal">cm</small></span>
                              </div>
                            )}
                            {event.bmi && (
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">IMC</span>
                                <span className="text-base font-bold text-slate-900">{event.bmi}</span>
                              </div>
                            )}
                            {event.z_score_weight_height !== undefined && (
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">P/E (DP)</span>
                                <span className={cn(
                                  "text-base font-bold",
                                  event.z_score_weight_height < -2 ? "text-red-500" : 
                                  event.z_score_weight_height < -1 ? "text-amber-500" : "text-emerald-500"
                                )}>{event.z_score_weight_height}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Medication & Treatment Table-style */}
                        {event.prescriptions && event.prescriptions.length > 0 && (
                          <div className="mt-4 overflow-hidden rounded-xl border border-emerald-100 shadow-sm">
                            <div className="bg-emerald-600 px-3 py-1.5 flex items-center justify-between">
                              <span className="text-[10px] font-bold text-white uppercase tracking-widest">Prescrição & Suplementação</span>
                              <Activity size={12} className="text-white/80" />
                            </div>
                            <div className="divide-y divide-emerald-50">
                              {event.prescriptions.map((p, i) => {
                                const invItem = items.find(it => (p.item_id && it.id === p.item_id) || it.name.toLowerCase() === p.medication.toLowerCase());
                                const isPill = invItem?.dosage_form === 'comprimido';
                                const isLiquid = invItem?.dosage_form === 'liquido';
                                return (
                                  <div key={i} className="flex flex-col sm:grid sm:grid-cols-2 p-3 bg-emerald-50/30 text-sm group/row hover:bg-emerald-50/60 transition-colors">
                                    {p.medication && (
                                      <div className="flex flex-col">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-tight">Suplemento/Medicamento</span>
                                          {isPill && invItem?.package_units && (
                                            <span className="text-[9px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1 rounded">💊 {invItem.package_units} comp/cx</span>
                                          )}
                                          {isLiquid && invItem?.liquid_volume_ml && (
                                            <span className="text-[9px] font-bold text-cyan-700 bg-cyan-50 border border-cyan-200 px-1 rounded">🧴 {invItem.liquid_volume_ml} ml/frasco</span>
                                          )}
                                        </div>
                                        <span className="text-emerald-900 font-medium">
                                          {p.medication} {p.quantity ? `(${p.quantity} ${isPill ? 'cx' : isLiquid ? 'frasco(s)' : 'unid.'})` : ''}
                                        </span>
                                      </div>
                                    )}
                                    {p.treatment && (
                                      <div className="flex flex-col mt-2 sm:mt-0 sm:pl-4 sm:border-l sm:border-emerald-100/50">
                                        <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-tight">Posologia / Orientação</span>
                                        <span className="text-emerald-800">{p.treatment}</span>
                                        {p.duration_days && (
                                          <span className="text-[10px] text-slate-500 font-semibold mt-0.5">
                                            Duração: {p.duration_days} dias
                                            {p.start_date && p.start_date !== event.date ? ` • Início: ${formatDisplayDate(p.start_date)}` : ''}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Novo Acompanhamento */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  <Stethoscope size={24} className="text-emerald-600" />
                  {editingEventId ? 'Editar Acompanhamento Clínico' : 'Novo Acompanhamento Clínico'}
                </h2>
                <p className="text-sm text-slate-500 mt-1">Paciente: {patient.name}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenReferralFromEdit}
                  className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold px-3 py-1.5 rounded-xl border border-amber-200 flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                  title="Fazer encaminhamento com os dados deste atendimento"
                >
                  <FileText size={14} className="text-amber-600" />
                  Fazer Encaminhamento
                </button>
                <button onClick={handleCancelFollowup} className="p-2 text-slate-400 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer" title="Cancelar atendimento">
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <form id="followup-form" onSubmit={handleSaveEvent} className="space-y-6">
                
                {/* Hospitalized Warning Banner */}
                {isPatientHospitalized && (
                  <div className="bg-purple-50 border border-purple-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-purple-900 animate-in fade-in duration-300">
                    <div className="flex items-center gap-2.5">
                      <Building2 size={20} className="text-purple-600 shrink-0" />
                      <div>
                        <p className="font-bold">A criança consta atualmente como internada no hospital.</p>
                        <p className="text-[11px] text-purple-700 mt-0.5">Deseja apenas registrar que ela recebeu alta hospitalar sem preencher um acompanhamento ambulatorial completo?</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleCancelFollowup();
                        openDischargeModal();
                      }}
                      className="bg-purple-600 hover:bg-purple-700 text-white font-bold px-3 py-2 rounded-lg text-xs shrink-0 transition-all cursor-pointer shadow-sm active:scale-95"
                    >
                      Registrar Alta Hospitalar
                    </button>
                  </div>
                )}

                {/* Queue Match Alert Banner */}
                {queueAppointment && !editingEventId && !isCurrentEventRetroactive && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center gap-3 text-xs text-emerald-800 animate-in fade-in duration-300">
                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                    <div>
                      <p className="font-bold">
                        Criança identificada na fila ({queueAppointment.status === 'in_progress' ? 'Em Atendimento' : queueAppointment.status === 'waiting' ? 'Na Fila' : 'Agendado'})
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        Ao salvar este acompanhamento, o status passará direto para <strong>Atendidos Hoje</strong>.
                      </p>
                    </div>
                  </div>
                )}

                {/* Retroactive Date Alert Banner */}
                {isCurrentEventRetroactive && (
                  <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-3.5 flex items-start gap-3 text-xs text-amber-900 animate-in fade-in duration-300">
                    <Clock size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-amber-900 flex items-center gap-1.5">
                        <span>Registro em Data Retroativa ({eventDate ? parseLocalDate(eventDate).toLocaleDateString('pt-BR') : ''})</span>
                      </p>
                      <p className="text-[11px] text-amber-700 mt-0.5 leading-relaxed">
                        Modo histórico ativo: Você pode selecionar <strong>medicamentos e kits mesmo que estejam sem estoque atual</strong>. O registro não deduzirá do estoque físico de hoje.
                      </p>
                    </div>
                  </div>
                )}

                {/* Last Consultation Info Card */}
                {lastConsultation ? (
                  <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                          <History size={16} />
                        </span>
                        <div>
                          <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                            Dados da Última Consulta
                          </h4>
                          <p className="text-[11px] text-slate-500 font-medium">
                            {parseLocalDate(lastConsultation.date).toLocaleDateString('pt-BR')} • {formatProfessionalName(lastConsultation.professional)}
                          </p>
                        </div>
                      </div>
                      {lastConsultation.nutritional_status && (
                        <StatusBadge status={lastConsultation.nutritional_status} />
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-2xs">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Peso</p>
                        <p className="text-xs font-black text-slate-800 mt-0.5">
                          {lastConsultation.weight ? `${lastConsultation.weight} kg` : '--'}
                        </p>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-2xs">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Estatura</p>
                        <p className="text-xs font-black text-slate-800 mt-0.5">
                          {lastConsultation.height ? `${lastConsultation.height} cm` : '--'}
                        </p>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-2xs">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">P. Braquial (PB)</p>
                        <p className="text-xs font-black text-slate-800 mt-0.5">
                          {lastConsultation.muac ? `${lastConsultation.muac} cm` : '--'}
                        </p>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-2xs">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">P. Cefálico (PC)</p>
                        <p className="text-xs font-black text-slate-800 mt-0.5">
                          {lastConsultation.head_circumference ? `${lastConsultation.head_circumference} cm` : '--'}
                        </p>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-2xs col-span-2 sm:col-span-1">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">P/E (Z-Score)</p>
                        <p className={cn(
                          "text-xs font-black mt-0.5",
                          lastConsultation.z_score_weight_height && lastConsultation.z_score_weight_height < -2 ? "text-red-500" :
                          lastConsultation.z_score_weight_height && lastConsultation.z_score_weight_height < -1 ? "text-amber-500" : "text-emerald-600"
                        )}>
                          {lastConsultation.z_score_weight_height !== undefined ? lastConsultation.z_score_weight_height : '--'}
                        </p>
                      </div>
                    </div>

                    {lastConsultation.notes && (
                      <div className="bg-white/80 p-2.5 rounded-xl border border-slate-100 text-xs text-slate-600">
                        <span className="font-bold text-slate-700">Observações Anteriores: </span>
                        <span className="italic">{lastConsultation.notes}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-3 text-xs text-slate-500 flex items-center gap-2">
                    <History size={15} className="text-slate-400 shrink-0" />
                    <span>Primeiro acompanhamento clínico da criança (sem consultas anteriores registradas).</span>
                  </div>
                )}
                
                {/* Auto-filled Info */}
                <div className="flex flex-wrap gap-4 bg-emerald-50/50 p-4 rounded-xl border border-emerald-100">
                  <div className="flex-1 min-w-[120px]">
                    <p className="text-xs font-medium text-emerald-800 mb-1">Data do Atendimento</p>
                    <input 
                      required
                      type="date"
                      value={eventDate}
                      onChange={e => {
                        setEventDate(e.target.value);
                        if (e.target.value) {
                          const newDate = parseLocalDate(e.target.value);
                          if (!isNaN(newDate.getTime())) {
                            newDate.setDate(newDate.getDate() + 14);
                            setReturnDate(formatLocalDate(newDate));
                          }
                        }
                      }}
                      className="w-full bg-emerald-50/50 border-b-2 border-emerald-200 px-0 py-1 text-sm font-bold text-emerald-900 focus:border-emerald-500 focus:outline-none bg-transparent"
                    />
                  </div>
                  <div className="flex-1 min-w-[120px]">
                    <p className="text-xs font-medium text-emerald-800 mb-1">Profissional *</p>
                    <input 
                      required
                      type="text" 
                      value={professional} 
                      onChange={e => setProfessional(e.target.value)}
                      className="w-full bg-emerald-50/50 border-b-2 border-emerald-200 px-0 py-1 text-sm font-bold text-emerald-900 focus:border-emerald-500 focus:outline-none bg-transparent"
                    />
                  </div>
                  <div className="flex-1 min-w-[120px]">
                    <p className="text-xs font-medium text-emerald-800 mb-1">Idade Atual</p>
                    <p className="text-sm font-bold text-emerald-900">{ageInMonths} meses</p>
                  </div>
                </div>

                {/* Measurements */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">Peso (kg) *</label>
                    <input required type="number" step="0.01" value={newWeight} onChange={e => setNewWeight(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Ex: 8.5" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">Estatura (cm) *</label>
                    <input required type="number" step="0.1" value={newHeight} onChange={e => setNewHeight(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Ex: 72" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">P. Braquial (cm)</label>
                    <input type="number" step="0.1" value={newMuac} onChange={e => setNewMuac(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Ex: 12.5" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">P. Cefálico (cm)</label>
                    <input type="number" step="0.1" value={newHead} onChange={e => setNewHead(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Ex: 42" />
                  </div>
                </div>

                {/* Auto-calculated Results */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500 mb-1">IMC Calculado</p>
                      <p className="text-lg font-bold text-slate-800">{bmi}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500 mb-1">P/E (Z-Score OMS)</p>
                      <p className="text-lg font-bold text-slate-800">{zScore !== null ? zScore : '--'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500 mb-1">Status Nutricional (OMS)</p>
                      <div className="mt-1">
                        <StatusBadge status={calcStatus} />
                      </div>
                    </div>
                  </div>

                  {criteriaExplanation && criteriaExplanation.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/70 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-slate-700">Critério OMS:</span>
                      {criteriaExplanation.map((crit, idx) => (
                        <span key={idx} className="bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-700">
                          {crit}
                        </span>
                      ))}
                      {stuntingStatus && stuntingStatus !== 'N/A' && stuntingStatus !== 'Adequada' && (
                        <span className="bg-amber-50 px-2 py-0.5 rounded border border-amber-200 text-amber-800 font-medium" title="Déficit estatural crônico (não altera o diagnóstico agudo)">
                          E/I: {stuntingStatus} (Crônico)
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-slate-700">Observações Clínicas</label>
                  <textarea required rows={3} value={newNotes} onChange={e => setNewNotes(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Descreva a evolução, conduta..."></textarea>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">Data de Retorno (opcional)</label>
                    <input type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" />
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">Kits Entregues (selecione múltiplos se necessário)</label>
                    <div className="flex flex-wrap gap-2">
                      {kits.map(kit => (
                        <button
                          key={kit.id}
                          type="button"
                          onClick={() => handleToggleKit(kit.id)}
                          className={cn(
                            "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest border transition-all",
                            selectedKits.includes(kit.id) 
                              ? "bg-emerald-600 border-emerald-600 text-white shadow-lg shadow-emerald-200" 
                              : "bg-white border-slate-200 text-slate-400 hover:border-emerald-200 hover:text-emerald-600"
                          )}
                        >
                          {kit.name}
                        </button>
                      ))}
                    </div>
                    {selectedKits.length === 0 ? (
                      <p className="text-[10px] text-slate-400 italic">Nenhum kit selecionado</p>
                    ) : (
                      <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl space-y-1.5 mt-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                          Produtos inclusos nos kits selecionados:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedKits.flatMap(kitId => {
                            const kit = kits.find(k => k.id === kitId) || matchDefaultKitByIdOrName(kitId);
                            return kit?.items || [];
                          }).map((ki, i) => {
                            const invItem = items.find(it => it.id === ki.item_id) || matchInventoryItem({ itemId: ki.item_id, itemName: (ki as any).item_name }, items);
                            const pName = invItem?.name || (ki as any).item_name || 'Insumo';
                            const pUnit = invItem?.unit || 'un';
                            return (
                              <span key={i} className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900 bg-white px-2 py-0.5 rounded border border-emerald-200 shadow-2xs">
                                • {pName}: {ki.quantity} {pUnit}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Medication and Treatment (Dynamic) */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-sm font-medium text-slate-700">Medicamentos e Suplementos</label>
                      <p className="text-[11px] text-slate-500">
                        A data da próxima caixa/frasco é calculada automaticamente conforme a posologia e a apresentação cadastrada no estoque.
                      </p>
                    </div>
                    <button 
                      type="button" 
                      onClick={addPrescription}
                      className="text-xs font-medium text-emerald-600 hover:text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 cursor-pointer"
                    >
                      <Plus size={14} /> Adicionar
                    </button>
                  </div>
                  
                  {prescriptions.map((p, index) => {
                    const selectedItem = items.find(i => i.id === p.item_id);
                    const isPill = selectedItem?.dosage_form === 'comprimido';
                    const isLiquid = selectedItem?.dosage_form === 'liquido';
                    const effectiveStartDate = p.start_date || eventDate;
                    const calc = calculateMedicationDuration(
                      selectedItem, 
                      p.treatment, 
                      parseInt(p.quantity) || 1, 
                      effectiveStartDate
                    );

                    return (
                      <div key={p.id} className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                          <div className="sm:col-span-4 space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-500 uppercase">Item do Estoque</label>
                              {isCurrentEventRetroactive && p.item_id === 'custom' ? (
                                <button
                                  type="button"
                                  onClick={() => updatePrescription(p.id, 'item_id', '')}
                                  className="text-[9px] text-emerald-600 hover:underline font-bold"
                                >
                                  Escolher da lista
                                </button>
                              ) : isCurrentEventRetroactive ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    updatePrescription(p.id, 'item_id', 'custom');
                                    updatePrescription(p.id, 'medication', '');
                                  }}
                                  className="text-[9px] text-amber-600 hover:underline font-bold"
                                >
                                  Digitar outro
                                </button>
                              ) : null}
                            </div>

                            {p.item_id === 'custom' ? (
                              <input
                                type="text"
                                value={p.medication}
                                onChange={e => updatePrescription(p.id, 'medication', e.target.value)}
                                placeholder="Nome do medicamento/suplemento..."
                                className="w-full bg-white border border-amber-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none transition-all"
                              />
                            ) : (
                              <select
                                value={p.item_id || ''}
                                onChange={e => {
                                  if (e.target.value === '__custom__') {
                                    updatePrescription(p.id, 'item_id', 'custom');
                                    updatePrescription(p.id, 'medication', '');
                                  } else {
                                    updatePrescription(p.id, 'item_id', e.target.value);
                                  }
                                }}
                                className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all truncate"
                              >
                                <option value="">Selecione do estoque...</option>
                                {items
                                  .filter(i => !i.internal_use && !i.is_patrimonio && (isCurrentEventRetroactive || i.quantity > 0 || i.id === p.item_id))
                                  .map(item => (
                                    <option key={item.id} value={item.id}>
                                      {item.name} {item.quantity <= 0 ? '(Sem estoque - Histórico)' : `(${item.quantity} disp.)`} {item.dosage_form === 'comprimido' && item.package_units ? `[${item.package_units} comp/cx]` : item.dosage_form === 'liquido' && item.liquid_volume_ml ? `[${item.liquid_volume_ml} ml/frasco]` : ''}
                                    </option>
                                  ))}
                                {isCurrentEventRetroactive && (
                                  <option value="__custom__">➕ Outro medicamento (não cadastrado)</option>
                                )}
                              </select>
                            )}
                          </div>

                          <div className="sm:col-span-4 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase">Posologia / Orientação</label>
                            <input 
                              type="text" 
                              value={p.treatment} 
                              onChange={e => updatePrescription(p.id, 'treatment', e.target.value)} 
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" 
                              placeholder={
                                isPill 
                                  ? "Ex: 1 comp 2x ao dia" 
                                  : isLiquid 
                                  ? "Ex: 5ml 2x ao dia" 
                                  : "Ex: 1 sachê 2x ao dia"
                              } 
                            />
                          </div>

                          <div className="sm:col-span-2 space-y-1">
                            <label className="text-[10px] font-bold text-slate-500 uppercase">
                              {isPill ? 'Qtd (Caixas)' : isLiquid ? 'Qtd (Frascos)' : 'Qtd (Retirada)'}
                            </label>
                            <input 
                              type="number" 
                              value={p.quantity} 
                              onChange={e => updatePrescription(p.id, 'quantity', e.target.value)} 
                              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all font-semibold" 
                              placeholder="Qtd" 
                              min="1"
                            />
                          </div>

                          <div className="sm:col-span-2 space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-500 uppercase">Uso (Dias)</label>
                              {calc.durationDays && (
                                <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1 rounded">Auto</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input 
                                type="number" 
                                value={p.duration_days} 
                                onChange={e => updatePrescription(p.id, 'duration_days', e.target.value)} 
                                className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" 
                                placeholder="Dias" 
                                min="1"
                              />
                              {prescriptions.length > 1 && (
                                <button 
                                  type="button" 
                                  onClick={() => removePrescription(p.id)}
                                  className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                                  title="Remover medicamento"
                                >
                                  <X size={16} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Quick Posology Chips */}
                        {selectedItem && (isPill || isLiquid) && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight mr-1">Sugestões:</span>
                            {isPill ? (
                              [
                                '1 comp 1x ao dia',
                                '1 comp 2x ao dia',
                                '1 comp de 8 em 8h',
                                '1/2 comp ao dia'
                              ].map(sug => (
                                <button
                                  key={sug}
                                  type="button"
                                  onClick={() => updatePrescription(p.id, 'treatment', sug)}
                                  className={cn(
                                    "text-[11px] px-2 py-0.5 rounded-full border transition-all cursor-pointer",
                                    p.treatment === sug
                                      ? "bg-emerald-600 text-white border-emerald-600 font-bold"
                                      : "bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-700"
                                  )}
                                >
                                  {sug}
                                </button>
                              ))
                            ) : (
                              [
                                '2.5ml 2x ao dia',
                                '5ml 2x ao dia',
                                '5ml 3x ao dia',
                                '5ml de 8 em 8h',
                                '10ml 1x ao dia'
                              ].map(sug => (
                                <button
                                  key={sug}
                                  type="button"
                                  onClick={() => updatePrescription(p.id, 'treatment', sug)}
                                  className={cn(
                                    "text-[11px] px-2 py-0.5 rounded-full border transition-all cursor-pointer",
                                    p.treatment === sug
                                      ? "bg-cyan-600 text-white border-cyan-600 font-bold"
                                      : "bg-white text-slate-600 border-slate-200 hover:border-cyan-300 hover:text-cyan-700"
                                  )}
                                >
                                  {sug}
                                </button>
                              ))
                            )}
                          </div>
                        )}

                        {/* Start Date Option */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                          <div className="flex items-center gap-2">
                            <label className="text-[10px] font-bold text-slate-500 uppercase whitespace-nowrap">
                              Início da contagem de uso:
                            </label>
                            <input
                              type="date"
                              value={p.start_date || eventDate}
                              onChange={e => updatePrescription(p.id, 'start_date', e.target.value)}
                              className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all"
                            />
                          </div>
                          {p.start_date && p.start_date !== eventDate ? (
                            <button
                              type="button"
                              onClick={() => updatePrescription(p.id, 'start_date', '')}
                              className="text-[10px] font-bold text-emerald-600 hover:underline cursor-pointer"
                            >
                              Usar dia da entrega ({formatDisplayDate(eventDate)})
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400">
                              Contando a partir do dia da entrega
                            </span>
                          )}
                        </div>

                        {/* Calculation Feedback / Renewal Date */}
                        {selectedItem && (
                          <div className="pt-1">
                            {calc.durationDays && calc.renewalDateStr ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-emerald-50/80 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                                <div className="flex items-center gap-1.5">
                                  <span>
                                    {isPill ? '💊' : isLiquid ? '🧴' : '📦'} {calc.explanation?.split('.')[0]}.
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 font-bold bg-white text-emerald-700 px-2.5 py-1 rounded-md border border-emerald-200 shadow-2xs">
                                  <Calendar size={13} className="text-emerald-600" />
                                  <span>Próxima {calc.packageLabel}: {formatDisplayDate(calc.renewalDateStr)}</span>
                                </div>
                              </div>
                            ) : isPill && !selectedItem.package_units ? (
                              <div className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 flex items-center gap-1.5">
                                <span>⚠️ Configure a quantidade de comprimidos por caixa no <strong>Estoque</strong> para calcular a data da próxima caixa.</span>
                              </div>
                            ) : isLiquid && !selectedItem.liquid_volume_ml ? (
                              <div className="text-[11px] text-cyan-800 bg-cyan-50 p-2 rounded-lg border border-cyan-200 flex items-center gap-1.5">
                                <span>⚠️ Configure o volume em ml do frasco no <strong>Estoque</strong> para calcular a data do próximo frasco.</span>
                              </div>
                            ) : (isPill || isLiquid) && (!p.treatment || !calc.dailyDose) ? (
                              <div className="text-[11px] text-slate-500 bg-white p-2 rounded-lg border border-dashed border-slate-200 flex items-center gap-1.5">
                                <Sparkles size={12} className="text-emerald-500 shrink-0" />
                                <span>
                                  {isPill 
                                    ? `Caixa com ${selectedItem.package_units} comprimidos. Preencha a posologia para calcular a duração e data da próxima caixa.` 
                                    : `Frasco com ${selectedItem.liquid_volume_ml} ml. Preencha a posologia para calcular a duração e data do próximo frasco.`}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </form>
            </div>

            <div className="p-6 border-t border-slate-100 bg-slate-50 flex flex-wrap justify-between items-center gap-3">
              <button 
                type="button"
                onClick={handleOpenReferralFromEdit}
                className="bg-amber-50 text-amber-800 hover:bg-amber-100 px-4 py-3 rounded-xl font-bold uppercase tracking-widest text-[10px] border border-amber-200 transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                title="Fazer encaminhamento com os dados desta consulta"
              >
                <FileText size={13} className="text-amber-600" />
                Fazer Encaminhamento
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button 
                  type="button"
                  onClick={handleCancelFollowup} 
                  className="px-5 py-3 rounded-xl font-medium text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                
                {isPatientHospitalized && (
                  <button
                    type="button"
                    onClick={() => {
                      handleCancelFollowup();
                      openDischargeModal();
                    }}
                    className="bg-purple-50 text-purple-700 hover:bg-purple-100 px-5 py-3 rounded-xl font-bold uppercase tracking-widest text-[10px] border border-purple-200 transition-all shadow-sm cursor-pointer flex items-center gap-1.5"
                    title="Registrar alta do hospital sem precisar concluir um acompanhamento completo"
                  >
                    <CheckCircle2 size={13} className="text-purple-600" />
                    Alta Hospitalar
                  </button>
                )}

                <button 
                  type="button"
                  onClick={(e) => {
                    handleSaveEvent(e as any, true);
                  }}
                  className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-5 py-3 rounded-xl font-bold uppercase tracking-widest text-[10px] border border-emerald-200 transition-all shadow-sm cursor-pointer"
                >
                  Alta do Programa
                </button>
                
                <button 
                  type="submit" 
                  form="followup-form"
                  className="bg-slate-900 hover:bg-black text-white px-7 py-3 rounded-xl font-bold uppercase tracking-widest text-[10px] transition-all shadow-xl shadow-slate-900/10 cursor-pointer"
                >
                  {editingEventId ? 'Salvar Alterações' : 'Concluir Atendimento'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Gerar Encaminhamento */}
      {isReferralModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  <FileText size={24} className="text-emerald-600" />
                  Gerar Encaminhamento
                </h2>
                <p className="text-sm text-slate-500 mt-1">Paciente: {patient.name}</p>
              </div>
              <button onClick={() => setIsReferralModalOpen(false)} className="p-2 text-slate-400 hover:bg-slate-200 rounded-xl transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <form id="referral-form" onSubmit={handlePrintReferral} className="space-y-6">
                {/* Auto-filled Info */}
                <div className="grid grid-cols-2 gap-4 bg-emerald-50/50 p-4 rounded-xl border border-emerald-100">
                  <div>
                    <p className="text-xs font-medium text-emerald-800 mb-1">Nome da Criança</p>
                    <p className="text-sm font-bold text-emerald-900">{patient.name}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-emerald-800 mb-1">Idade</p>
                    <p className="text-sm font-bold text-emerald-900">{ageInMonths} meses</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-emerald-800 mb-1">Acompanhante</p>
                    <p className="text-sm font-bold text-emerald-900">{patient.guardian_name}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-emerald-800 mb-1">Data</p>
                    <p className="text-sm font-bold text-emerald-900">{new Date().toLocaleDateString()}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs font-medium text-emerald-800 mb-1">Profissional Responsável *</p>
                    <input 
                      required
                      type="text" 
                      value={refProfessional} 
                      onChange={e => setRefProfessional(e.target.value)}
                      placeholder="Nome do profissional"
                      className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Measurements */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">Peso (g) *</label>
                    <input required type="number" value={refWeight} onChange={e => setRefWeight(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">Estatura (cm) *</label>
                    <input required type="number" step="0.1" value={refHeight} onChange={e => setRefHeight(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-slate-700">Índice P/E (Z-Score)</label>
                    <input type="number" step="0.01" value={refPE} onChange={e => setRefPE(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" />
                  </div>
                </div>

                {/* Edema */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <label className="text-sm font-medium text-slate-700">Presença de Edema?</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="edema" value="Sim" checked={edema === 'Sim'} onChange={() => setEdema('Sim')} className="text-emerald-600 focus:ring-emerald-500" />
                      <span className="text-sm text-slate-700">Sim</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="edema" value="Não" checked={edema === 'Não'} onChange={() => { setEdema('Não'); setEdemaLocation(''); }} className="text-emerald-600 focus:ring-emerald-500" />
                      <span className="text-sm text-slate-700">Não</span>
                    </label>
                  </div>
                  {edema === 'Sim' && (
                    <div className="mt-2">
                      <label className="text-sm font-medium text-slate-700 mb-1 block">Onde?</label>
                      <input required type="text" value={edemaLocation} onChange={e => setEdemaLocation(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Ex: Membros inferiores, face..." />
                    </div>
                  )}
                </div>

                {/* Status da Criança */}
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-slate-700">Status Clínico / Nutricional da Criança: *</label>
                    <span className="text-[11px] text-slate-400">Atualiza a ficha do paciente</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {['DAG', 'DAM', 'Internada', 'Risco', 'Adequado', 'Encaminhada'].map(statusOption => (
                      <button
                        key={statusOption}
                        type="button"
                        onClick={() => {
                          setRefStatus(statusOption);
                          if (statusOption === 'Internada') {
                            setIsHospitalized('Sim');
                          }
                        }}
                        className={cn(
                          "px-2.5 py-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer",
                          refStatus === statusOption
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20"
                            : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/30"
                        )}
                      >
                        {statusOption}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Situação de Internação */}
                <div className="space-y-3 border-t border-slate-100 pt-4 bg-purple-50/50 p-4 rounded-xl border border-purple-100">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-purple-600 inline-block"></span>
                      A criança está internada? *
                    </label>
                    <div className="flex gap-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input 
                          type="radio" 
                          name="isHospitalized" 
                          value="Não" 
                          checked={isHospitalized === 'Não'} 
                          onChange={() => {
                            setIsHospitalized('Não');
                            if (refStatus === 'Internada') setRefStatus('DAG');
                          }} 
                          className="text-purple-600 focus:ring-purple-500" 
                        />
                        <span className="text-sm font-medium text-slate-700">Não</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input 
                          type="radio" 
                          name="isHospitalized" 
                          value="Sim" 
                          checked={isHospitalized === 'Sim'} 
                          onChange={() => {
                            setIsHospitalized('Sim');
                            setRefStatus('Internada');
                          }} 
                          className="text-purple-600 focus:ring-purple-500" 
                        />
                        <span className="text-sm font-bold text-purple-900">Sim (Internada)</span>
                      </label>
                    </div>
                  </div>

                  {isHospitalized === 'Sim' && (
                    <div className="mt-3 space-y-1 animate-in fade-in duration-200">
                      <label className="text-xs font-semibold text-purple-900">Hospital / Unidade de Saúde de Internação</label>
                      <input 
                        type="text" 
                        value={hospitalName} 
                        onChange={e => setHospitalName(e.target.value)} 
                        placeholder="Ex: Hospital Provincial de Pemba - Enfermaria Pediátrica" 
                        className="w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 outline-none transition-all shadow-xs"
                      />
                    </div>
                  )}
                </div>

                {/* Referral Reason */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <label className="text-sm font-medium text-slate-700">Encaminhamento Para: *</label>
                  <div className="space-y-2">
                    {[
                      'Orientação Nutricional no centro de Saude',
                      'Suplementação Alimentar',
                      'Tratamento de Desnutrição grave sem complicações',
                      'Internamento para desnutrição grave',
                      'Outro'
                    ].map(reason => (
                      <label key={reason} className="flex items-center gap-2 cursor-pointer">
                        <input 
                          required 
                          type="radio" 
                          name="referralReason" 
                          value={reason} 
                          checked={referralReason === reason} 
                          onChange={() => {
                            setReferralReason(reason);
                            if (reason === 'Internamento para desnutrição grave') {
                              setIsHospitalized('Sim');
                              setRefStatus('Internada');
                            }
                          }} 
                          className="text-emerald-600 focus:ring-emerald-500" 
                        />
                        <span className="text-sm text-slate-700">{reason}</span>
                      </label>
                    ))}
                  </div>
                  {referralReason === 'Outro' && (
                    <div className="mt-2">
                      <label className="text-sm font-medium text-slate-700 mb-1 block">Qual motivo?</label>
                      <input required type="text" value={otherReason} onChange={e => setOtherReason(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none transition-all" placeholder="Descreva o motivo..." />
                    </div>
                  )}
                </div>
              </form>
            </div>

            <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
              <button onClick={() => setIsReferralModalOpen(false)} className="px-6 py-2.5 rounded-xl font-medium text-slate-600 hover:bg-slate-200 transition-colors">
                Cancelar
              </button>
              <button type="submit" form="referral-form" className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2.5 rounded-xl font-medium transition-colors shadow-sm flex items-center gap-2">
                <FileText size={18} />
                Salvar e Imprimir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Enviar Atualização de Impacto */}
      {isImpactModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                  <Heart size={24} className="text-amber-600 fill-amber-600" />
                  Atualização de Impacto • {patient.name}
                </h3>
                <p className="text-[11px] font-bold text-amber-700 mt-1 flex items-center gap-1">
                  🔒 Visível exclusivamente para os padrinhos de {patient.name}
                </p>
              </div>
              <button onClick={() => setIsImpactModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-2 hover:bg-white rounded-full transition-all">
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleSendImpactUpdate} className="p-8 space-y-6">
              <div className="space-y-3">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1">
                  <Sparkles size={12} className="text-amber-500" /> Sugestões Inteligentes
                </label>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((s, i) => (
                    <button 
                      key={i}
                      type="button"
                      onClick={() => setImpactMessage(s.text)}
                      className="text-[10px] font-bold bg-white border border-slate-200 hover:border-amber-500 hover:text-amber-600 px-3 py-2 rounded-xl transition-all shadow-sm"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Mensagem Final</label>
                <textarea 
                  value={impactMessage}
                  onChange={(e) => setImpactMessage(e.target.value)}
                  rows={4}
                  required
                  placeholder="Selecione uma sugestão acima ou escreva aqui..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-sm focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500 outline-none transition-all resize-none font-medium text-slate-700"
                />
              </div>

              <div className="flex gap-4">
                <button 
                  type="button"
                  onClick={() => setIsImpactModalOpen(false)}
                  className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={!impactMessage.trim()}
                  className="flex-1 bg-slate-900 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black transition-all shadow-xl active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Send size={16} />
                  Enviar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Observation Modal (Observadores de Saúde & Equipe) */}
      {isObservationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-[2.5rem] p-8 max-w-xl w-full shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                  <MessageSquare size={22} />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">Observação Clínica</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Parecer e notas técnicas sobre {patient.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setIsObservationModalOpen(false)}
                className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveObservation} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Data da Observação
                  </label>
                  <input 
                    type="date"
                    value={observationDate}
                    onChange={(e) => setObservationDate(e.target.value)}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all font-medium text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                    Profissional / Especialidade
                  </label>
                  <input 
                    type="text"
                    value={observationProfessional}
                    onChange={(e) => setObservationProfessional(e.target.value)}
                    placeholder="Ex: Dra. Mariana - Pediatra"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all font-medium text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                  Parecer Clínico / Observações *
                </label>
                <textarea 
                  value={observationNotes}
                  onChange={(e) => setObservationNotes(e.target.value)}
                  rows={5}
                  required
                  placeholder="Descreva suas observações técnicas sobre o quadro da criança, acompanhamento de evolução, alertas ou considerações multidisciplinares..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all resize-none font-medium text-slate-800 leading-relaxed"
                />
              </div>

              <div className="flex gap-4 pt-2">
                <button 
                  type="button"
                  onClick={() => setIsObservationModalOpen(false)}
                  className="flex-1 bg-slate-100 text-slate-600 py-3.5 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={!observationNotes.trim() || isSavingObservation}
                  className="flex-1 bg-indigo-600 text-white py-3.5 rounded-xl font-bold text-sm hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSavingObservation ? 'Salvando...' : 'Salvar Observação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Registrar Internação Hospitalar */}
      {isHospitalizationModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center">
                  <Building2 size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Registrar Internação</h3>
                  <p className="text-xs text-slate-500 font-medium">Internação hospitalar de {patient.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setIsHospitalizationModalOpen(false)} 
                className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 text-xs text-purple-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-purple-800">
                <Building2 size={14} /> Regra de Consultas e Fila Clínica:
              </p>
              <p className="leading-relaxed">
                Ao registrar que a criança está internada, o status mudará para <strong>Internada</strong>. Ela sairá automaticamente da fila de consultas, não será computada em faltas nem gerará retornos pendentes enquanto estiver no hospital.
              </p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleConfirmHospitalization(); }} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Data da Internação *
                </label>
                <input 
                  type="date"
                  value={hospDate}
                  onChange={(e) => setHospDate(e.target.value)}
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none font-medium text-slate-800"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Hospital / Unidade de Saúde *
                </label>
                <input 
                  type="text"
                  value={hospHospitalName}
                  onChange={(e) => setHospHospitalName(e.target.value)}
                  placeholder="Ex: Hospital Geral, Hospital Municipal, Centro Pediátrico..."
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none font-medium text-slate-800"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Motivo / Diagnóstico da Internação
                </label>
                <input 
                  type="text"
                  value={hospReason}
                  onChange={(e) => setHospReason(e.target.value)}
                  placeholder="Ex: Desnutrição Aguda Grave com complicações, Infecção respiratória..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none font-medium text-slate-800"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Observações Clínicas Adicionais
                </label>
                <textarea 
                  value={hospNotes}
                  onChange={(e) => setHospNotes(e.target.value)}
                  rows={3}
                  placeholder="Anotações sobre leito, contato com familiares, parecer médico do hospital..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-purple-500 outline-none font-medium resize-none text-slate-800"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setIsHospitalizationModalOpen(false)}
                  className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isSavingHospitalization}
                  className="flex-1 bg-purple-600 text-white py-3 rounded-xl font-bold text-sm hover:bg-purple-700 transition-all shadow-md shadow-purple-200 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  {isSavingHospitalization ? 'Salvando...' : 'Confirmar Internação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Registrar Alta Hospitalar */}
      {isDischargeModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Registrar Alta Hospitalar</h3>
                  <p className="text-xs text-slate-500 font-medium">Retorno ao acompanhamento ambulatorial de {patient.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setIsDischargeModalOpen(false)} 
                className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-emerald-800">
                <CheckCircle2 size={14} /> Retorno à Rotina de Consultas:
              </p>
              <p className="leading-relaxed">
                A criança sairá da condição de internação hospitalar e retornará ao fluxo de consultas ambulatoriais e visitas domiciliares comunitárias.
              </p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleConfirmDischarge(); }} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">
                    Data da Alta *
                  </label>
                  <input 
                    type="date"
                    value={hospDischargeDate}
                    onChange={(e) => setHospDischargeDate(e.target.value)}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-slate-800"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">
                    Status Nutricional na Alta *
                  </label>
                  <select
                    value={hospDischargeStatus}
                    onChange={(e) => setHospDischargeStatus(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-bold text-slate-700"
                  >
                    <option value="DAG">DAG (Grave)</option>
                    <option value="DAM">DAM (Moderada)</option>
                    <option value="Risco">Risco Nutricional</option>
                    <option value="Adequado">Adequado / Recuperado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">
                    Peso na Alta (kg)
                  </label>
                  <input 
                    type="number"
                    step="0.01"
                    value={hospDischargeWeight}
                    onChange={(e) => setHospDischargeWeight(e.target.value)}
                    placeholder={latestWeightEvent?.weight ? String(latestWeightEvent.weight) : "0.00"}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-slate-800"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">
                    Estatura na Alta (cm)
                  </label>
                  <input 
                    type="number"
                    step="0.1"
                    value={hospDischargeHeight}
                    onChange={(e) => setHospDischargeHeight(e.target.value)}
                    placeholder={latestHeightEvent?.height ? String(latestHeightEvent.height) : "0.0"}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Data da Próxima Consulta Ambulatorial
                </label>
                <input 
                  type="date"
                  value={hospDischargeReturnDate}
                  onChange={(e) => setHospDischargeReturnDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-medium text-slate-800"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Orientações da Alta / Observações
                </label>
                <textarea 
                  value={hospDischargeNotes}
                  onChange={(e) => setHospDischargeNotes(e.target.value)}
                  rows={3}
                  placeholder="Relatório de alta do hospital, orientações da equipe, medicamentos a manter..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-medium resize-none text-slate-800"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setIsDischargeModalOpen(false)}
                  className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isSavingDischarge}
                  className="flex-1 bg-emerald-600 text-white py-3 rounded-xl font-bold text-sm hover:bg-emerald-700 transition-all shadow-md shadow-emerald-200 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  {isSavingDischarge ? 'Salvando...' : 'Confirmar Alta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Retorno para a Fila de Espera */}
      {isReturnToWaitingModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <RotateCcw size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Voltar para a Fila de Espera</h3>
                  <p className="text-xs text-slate-500 font-medium">Reingresso por faltas no programa • {patient.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setIsReturnToWaitingModalOpen(false)} 
                className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-2">
              <p className="font-bold flex items-center gap-1.5 text-amber-800 text-sm">
                <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                Confirma a ida dessa criança para a fila de espera?
              </p>
              <p className="leading-relaxed text-amber-900/90">
                A criança <strong>{patient.name}</strong> será movida para a fila de espera e posicionada <strong>por último na fila</strong>.
              </p>
              <p className="leading-relaxed text-amber-900/90">
                Ela será acompanhada de um <strong>aviso destacado na fila de espera</strong> informando que já tem cadastro e estava passando por atendimento anteriormente no programa de nutrição.
              </p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 text-xs space-y-1">
              <p className="font-bold text-slate-600 uppercase tracking-wider text-[10px]">Últimas Medidas a Anexar na Fila:</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-slate-700">
                <div>
                  <span className="text-slate-400 font-bold">Peso:</span> {latestWeightEvent?.weight ? `${latestWeightEvent.weight} kg` : '--'}
                </div>
                <div>
                  <span className="text-slate-400 font-bold">Estatura:</span> {latestHeightEvent?.height ? `${latestHeightEvent.height} cm` : '--'}
                </div>
                <div>
                  <span className="text-slate-400 font-bold">PB:</span> {latestMuacEvent?.muac ? `${latestMuacEvent.muac} cm` : '--'}
                </div>
                <div>
                  <span className="text-slate-400 font-bold">PC:</span> {latestHeadEvent?.head_circumference ? `${latestHeadEvent.head_circumference} cm` : '--'}
                </div>
              </div>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); handleConfirmReturnToWaitingList(); }} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Motivo / Observações da ida para a Fila de Espera
                </label>
                <textarea 
                  value={returnToWaitingReason}
                  onChange={(e) => setReturnToWaitingReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="Descreva o motivo (ex: faltou aos atendimentos consecutivos do programa)..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-amber-500 outline-none font-medium text-slate-800 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setIsReturnToWaitingModalOpen(false)}
                  className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isSubmittingReturnToWaiting}
                  className="flex-1 bg-amber-600 text-white py-3 rounded-xl font-bold text-sm hover:bg-amber-700 transition-all shadow-md shadow-amber-200 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  {isSubmittingReturnToWaiting ? (
                    'Movendo para a Fila...'
                  ) : (
                    <>
                      <RotateCcw size={16} />
                      Confirmar Ida para a Fila
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Encerrar Atendimento */}
      {isCloseCareModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6 border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center">
                  <UserX size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Encerrar Atendimento</h3>
                  <p className="text-xs text-slate-500 font-medium">Registro de desligamento • {patient.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setIsCloseCareModalOpen(false)} 
                className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-900 space-y-2">
              <p className="font-bold flex items-center gap-1.5 text-rose-800 text-sm">
                <AlertTriangle size={16} className="text-rose-600 shrink-0" />
                Deseja confirmar o encerramento do atendimento?
              </p>
              <p className="leading-relaxed text-rose-900/90">
                A criança será marcada como <strong>Encerrado</strong> e transferida para a nova área de <strong>Histórico (Altas & Encerrados)</strong>.
              </p>
              <p className="leading-relaxed text-rose-900/90">
                É obrigatório informar uma justificativa clara para registrar o desligamento da criança no prontuário.
              </p>
            </div>

            <form onSubmit={handleConfirmCloseCare} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Data do Encerramento *
                </label>
                <input 
                  type="date"
                  value={closeCareDate}
                  onChange={(e) => setCloseCareDate(e.target.value)}
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-rose-500 outline-none font-medium text-slate-800"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    Motivos Rápidos / Seleção Prévia
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[
                    'Mudança de cidade / região',
                    'Abandono de tratamento',
                    'Ultrapassou faixa etária',
                    'Solicitação do responsável',
                    'Transferência para outra unidade',
                    'Falecimento',
                    'Outros'
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCloseCareReason(prev => prev ? `${prev} - ${preset}` : preset)}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Justificativa do Encerramento *
                </label>
                <textarea 
                  value={closeCareReason}
                  onChange={(e) => setCloseCareReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="Descreva detalhadamente o motivo do encerramento do atendimento..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-rose-500 outline-none font-medium text-slate-800 resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button 
                  type="button"
                  onClick={() => setIsCloseCareModalOpen(false)}
                  className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={isSubmittingCloseCare}
                  className="flex-1 bg-rose-600 text-white py-3 rounded-xl font-bold text-sm hover:bg-rose-700 transition-all shadow-md shadow-rose-200 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                >
                  {isSubmittingCloseCare ? (
                    'Encerrando...'
                  ) : (
                    <>
                      <UserX size={16} />
                      Confirmar Encerramento
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>

    {/* Print Layout */}
    <div id="print-area" className="hidden print:block bg-white text-black p-8 font-sans">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-8 border-b-2 border-black pb-4">
          <h1 className="text-2xl font-bold uppercase">Ficha de Encaminhamento</h1>
          <p className="text-sm mt-1">Programa de Nutrição Infantil - YAHope</p>
        </div>
        
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <p><strong>Nome da Criança:</strong> {patient.name}</p>
            <p><strong>Idade:</strong> {ageInMonths} meses</p>
            <p><strong>Nome do Acompanhante:</strong> {patient.guardian_name}</p>
            <p><strong>Data:</strong> {new Date().toLocaleDateString()}</p>
          </div>
          
          <div className="grid grid-cols-3 gap-4 border-t border-b border-gray-300 py-4">
            <p><strong>Peso (P):</strong> {refWeight} g</p>
            <p><strong>Estatura (E):</strong> {refHeight} cm</p>
            <p><strong>Índice P/E:</strong> {refPE}</p>
          </div>
          
          <div>
            <p><strong>Presença de Edema:</strong> {edema}{edema === 'Sim' && edemaLocation ? ` (${edemaLocation})` : ''}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-b border-gray-300 py-3 text-sm">
            <p><strong>Status Clínico / Nutricional:</strong> {refStatus}</p>
            <p><strong>Criança Internada:</strong> {isHospitalized === 'Sim' ? `Sim ${hospitalName ? `(${hospitalName})` : ''}` : 'Não'}</p>
          </div>
          
          <div className="mt-8">
            <h2 className="font-bold text-lg mb-3">Encaminhamento Para:</h2>
            <ul className="list-none space-y-3">
              <li className={referralReason === 'Orientação Nutricional no centro de Saude' ? 'font-bold' : ''}>
                [ {referralReason === 'Orientação Nutricional no centro de Saude' ? 'X' : ' '} ] Orientação Nutricional no centro de Saúde
              </li>
              <li className={referralReason === 'Suplementação Alimentar' ? 'font-bold' : ''}>
                [ {referralReason === 'Suplementação Alimentar' ? 'X' : ' '} ] Suplementação Alimentar
              </li>
              <li className={referralReason === 'Tratamento de Desnutrição grave sem complicações' ? 'font-bold' : ''}>
                [ {referralReason === 'Tratamento de Desnutrição grave sem complicações' ? 'X' : ' '} ] Tratamento de Desnutrição grave sem complicações
              </li>
              <li className={referralReason === 'Internamento para desnutrição grave' ? 'font-bold' : ''}>
                [ {referralReason === 'Internamento para desnutrição grave' ? 'X' : ' '} ] Internamento para desnutrição grave
              </li>
              <li className={referralReason === 'Outro' ? 'font-bold' : ''}>
                [ {referralReason === 'Outro' ? 'X' : ' '} ] Outro motivo: {referralReason === 'Outro' ? otherReason : '___________________________________'}
              </li>
            </ul>
          </div>
          
          <div className="mt-24 pt-8 border-t border-black text-center w-64 mx-auto">
            <p className="font-bold text-sm">{refProfessional.trim() || user?.name || 'Profissional'}</p>
            <p className="text-xs text-gray-600">Assinatura do Profissional</p>
          </div>
        </div>
      </div>
    </div>
    {isExportingPdf && (
      <GrowthChartsExportView
        patient={patient}
        events={patientEvents}
        containerRef={exportChartsRef}
      />
    )}
    </>
  );
}

function TabButton({ active, onClick, icon: Icon, children }: any) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap",
        active 
          ? "border-emerald-500 text-emerald-600 bg-emerald-50/50" 
          : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50"
      )}
    >
      <Icon size={18} />
      {children}
    </button>
  );
}

function InfoRow({ label, value }: { label: string, value: string }) {
  return (
    <div className="flex justify-between py-2 border-b border-slate-50 last:border-0">
      <span className="text-slate-500 text-sm">{label}</span>
      <span className="font-medium text-slate-900 text-sm text-right">{value}</span>
    </div>
  );
}
