import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useParams } from 'react-router-dom';
import MonacoEditor from '@monaco-editor/react';
import { endSession, getSessionById, submitAnswer, retryQuestionGeneration } from '../features/sessions/sessionSlice';

const LANGUAGES = [
  { label: 'JavaScript', value: 'javascript' }, { label: 'Python', value: 'python' },
  { label: 'Java', value: 'java' }, { label: 'C++', value: 'cpp' },
  { label: 'SQL', value: 'sql' }, { label: 'TypeScript', value: 'typescript' },
];

const ROLE_LANGUAGE = {
  'Software Engineer': 'javascript', 'Full Stack Developer': 'javascript', 'Frontend Developer': 'javascript',
  'Backend Developer': 'javascript', 'AI Engineer': 'python', 'Data Scientist': 'python', 'Data Analyst': 'sql',
  'Mechanical Engineer': 'cpp', 'Electrical Engineer': 'cpp', 'Electronics Engineer': 'cpp',
  'Business Analyst': 'sql', 'Graduate Trainee': 'python',
};

const DESIGNATION_STYLE = {
  hr: { primary: '#f472b6', secondary: '#a78bfa', rate: 0.98, pitch: 1.12, label: 'HR Manager' },
  recruiter: { primary: '#fb7185', secondary: '#fbbf24', rate: 1, pitch: 1.05, label: 'Recruiter' },
  engineer: { primary: '#2dd4bf', secondary: '#818cf8', rate: 0.96, pitch: 0.98, label: 'Senior Engineer' },
  lead: { primary: '#34d399', secondary: '#60a5fa', rate: 0.93, pitch: 0.94, label: 'Tech Lead' },
  executive: { primary: '#818cf8', secondary: '#38bdf8', rate: 0.91, pitch: 0.9, label: 'Executive' },
  product: { primary: '#a78bfa', secondary: '#2dd4bf', rate: 0.97, pitch: 1.02, label: 'Product Manager' },
};
const createEmptyDraft = () => ({ text: '', code: '', audioBlob: null, mode: 'voice' });
const micStatusKey = (sessionId) => `mic_permission_${sessionId}`;
const strikeCountKey = (sessionId) => `tab_strikes_${sessionId}`;
const readStoredNumber = (key) => {
  try {
    const value = Number(sessionStorage.getItem(key));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch { return 0; }
};
const readMicStatus = (sessionId) => {
  try { return sessionStorage.getItem(micStatusKey(sessionId)) || 'unchecked'; }
  catch { return 'unchecked'; }
};

const getDesignationStyle = (designation = '') => {
  const value = designation.toLowerCase();
  if (value.includes('hr') || value.includes('talent')) return DESIGNATION_STYLE.hr;
  if (value.includes('recruiter')) return DESIGNATION_STYLE.recruiter;
  if (value.includes('cto') || value.includes('ceo') || value.includes('vp of engineering') || value.includes('founder')) return DESIGNATION_STYLE.executive;
  if (value.includes('lead') || value.includes('manager')) return value.includes('product') || value.includes('project') ? DESIGNATION_STYLE.product : DESIGNATION_STYLE.lead;
  if (value.includes('product')) return DESIGNATION_STYLE.product;
  return DESIGNATION_STYLE.engineer;
};

const loadDrafts = (sessionId) => {
  try {
    const saved = JSON.parse(localStorage.getItem(`drafts_${sessionId}`) || '{}');
    return Object.fromEntries(Object.entries(saved).map(([key, draft]) => [key, {
      ...createEmptyDraft(),
      text: typeof draft?.text === 'string' ? draft.text : '',
      code: typeof draft?.code === 'string' ? draft.code : '',
    }]));
  } catch {
    return {};
  }
};

const InterviewRunner = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { activeSession, isLoading } = useSelector((state) => state.sessions);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [language, setLanguage] = useState('javascript');
  const [drafts, setDrafts] = useState(() => loadDrafts(sessionId));
  const [audioBlobs, setAudioBlobs] = useState({});
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [warningCount, setWarningCount] = useState(() => readStoredNumber(strikeCountKey(sessionId)));
  const [warningModal, setWarningModal] = useState(null);
  const [exitModal, setExitModal] = useState(false);
  const [actionModal, setActionModal] = useState(null);
  const [micStatus, setMicStatus] = useState(() => readMicStatus(sessionId));
  const [micSetupComplete, setMicSetupComplete] = useState(() => readMicStatus(sessionId) !== 'unchecked');
  const [checkingMic, setCheckingMic] = useState(false);
  const [micCheckMessage, setMicCheckMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [answerMessage, setAnswerMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [retryingGeneration, setRetryingGeneration] = useState(false);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const maxTimerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);
  const finalWarningTimerRef = useRef(null);
  const warningRef = useRef(warningCount);
  const pendingWarningRef = useRef(0);
  const leavingTabRef = useRef(false);
  const lastStrikeAtRef = useRef(0);
  const warningModalRef = useRef(null);
  const suspendTabDetectionRef = useRef(0);
  const ignoreTabEventsUntilRef = useRef(0);
  const initializedSessionRef = useRef(null);
  const endingRef = useRef(false);
  const submittingRef = useRef(false);

  const sessionMatches = String(activeSession?._id || '') === sessionId;
  const questions = useMemo(() => (sessionMatches ? activeSession?.questions || [] : []), [sessionMatches, activeSession?.questions]);
  const currentQuestion = questions[questionIndex];
  const currentQuestionText = currentQuestion?.questionText;
  const draftsByQuestion = useMemo(() => Object.fromEntries(questions.map((_, index) => {
    const storedDraft = drafts[index] || createEmptyDraft();
    return [index, {
      ...createEmptyDraft(),
      ...storedDraft,
      audioBlob: audioBlobs[index] || storedDraft.audioBlob || null,
      text: typeof storedDraft.text === 'string' ? storedDraft.text : '',
      code: typeof storedDraft.code === 'string' ? storedDraft.code : '',
    }];
  })), [questions, drafts, audioBlobs]);
  const currentDraft = draftsByQuestion[questionIndex] || createEmptyDraft();
  const activeMode = currentDraft.mode || 'voice';
  const currentAudio = audioBlobs[questionIndex] || currentDraft.audioBlob;
  const designationStyle = useMemo(() => getDesignationStyle(activeSession?.interviewerDesignation), [activeSession?.interviewerDesignation]);
  const canUseCode = currentQuestion?.questionType === 'coding' || activeSession?.interviewRound === 'System Design Round';
  const isLastQuestion = questionIndex === questions.length - 1;
  const failedQuestionIndex = questions.findIndex((question) => question.status === 'failed');
  const answeredCount = questions.filter((question) => question.isSubmitted || ['answered', 'skipped', 'evaluation-pending', 'evaluated'].includes(question.status)).length;
  const remainingCount = Math.max(0, questions.length - answeredCount);

  useEffect(() => {
    dispatch(getSessionById(sessionId));
  }, [dispatch, sessionId]);

  useEffect(() => {
    if (!sessionMatches || !questions.length || initializedSessionRef.current === sessionId) return;
    initializedSessionRef.current = sessionId;
    const firstUnsubmitted = questions.findIndex((question) => !question.isSubmitted || question.status === 'failed');
    setQuestionIndex(firstUnsubmitted === -1 ? questions.length - 1 : firstUnsubmitted);
    setLanguage(ROLE_LANGUAGE[activeSession.jobRole || activeSession.role] || 'javascript');
  }, [sessionMatches, questions, sessionId, activeSession]);

  useEffect(() => {
    if (sessionMatches && activeSession.status === 'completed') navigate(`/review/${sessionId}`, { replace: true });
  }, [sessionMatches, activeSession?.status, navigate, sessionId]);

  useEffect(() => {
    const persistable = Object.fromEntries(Object.entries(drafts).map(([key, draft]) => [key, { text: draft.text || '', code: draft.code || '' }]));
    localStorage.setItem(`drafts_${sessionId}`, JSON.stringify(persistable));
  }, [drafts, sessionId]);

  const cancelSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speakQuestion = useCallback((text = currentQuestion?.questionText) => {
    if (!text || muted || warningModal || exitModal || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice = ['en-IN', 'en-GB', 'en-US']
      .map((prefix) => voices.find((voice) => voice.lang?.toLowerCase().startsWith(prefix.toLowerCase())))
      .find(Boolean);
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = designationStyle.rate;
    utterance.pitch = designationStyle.pitch;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }, [currentQuestion?.questionText, muted, warningModal, exitModal, designationStyle]);

  useEffect(() => {
    if (!currentQuestionText || muted || warningModal || exitModal || !('speechSynthesis' in window)) return undefined;
    let timer;
    const synth = window.speechSynthesis;
    const speakWhenReady = () => {
      if (synth.getVoices().length) speakQuestion(currentQuestionText);
    };
    speakWhenReady();
    synth.addEventListener?.('voiceschanged', speakWhenReady);
    if (!synth.getVoices().length) timer = setTimeout(() => speakQuestion(currentQuestionText), 500);
    return () => {
      clearTimeout(timer);
      synth.removeEventListener?.('voiceschanged', speakWhenReady);
      synth.cancel();
      setSpeaking(false);
    };
  }, [currentQuestionText, muted, warningModal, exitModal, speakQuestion]);

  const stopRecording = useCallback(() => {
    clearInterval(timerRef.current);
    clearTimeout(maxTimerRef.current);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setRecording(false);
  }, []);

  useEffect(() => () => {
    cancelSpeech();
    clearInterval(timerRef.current);
    clearTimeout(maxTimerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    clearTimeout(autoAdvanceTimerRef.current);
    clearTimeout(finalWarningTimerRef.current);
  }, [cancelSpeech]);

  const openActionModal = (kind) => {
    setActionModal(kind);
  };
  const closeActionModal = () => {
    setActionModal(null);
  };
  const openExitModal = () => {
    stopRecording();
    cancelSpeech();
    setExitModal(true);
  };
  const closeExitModal = () => {
    setExitModal(false);
  };
  const openWarningModal = (warning) => {
    suspendTabDetectionRef.current += 1;
    warningModalRef.current = warning;
    setWarningModal(warning);
  };
  const closeWarningModal = () => {
    suspendTabDetectionRef.current = Math.max(0, suspendTabDetectionRef.current - 1);
    warningModalRef.current = null;
    setWarningModal(null);
  };

  const finishSession = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    setEnding(true);
    stopRecording();
    cancelSpeech();
    try {
      await dispatch(endSession(sessionId)).unwrap();
      localStorage.removeItem(`drafts_${sessionId}`);
      navigate(`/review/${sessionId}`);
    } catch (error) {
      const message = typeof error === 'string' ? error : error?.message || '';
      if (message.toLowerCase().includes('already completed')) {
        navigate(`/review/${sessionId}`);
      } else {
        endingRef.current = false;
        setEnding(false);
        setErrorMessage(message || 'Could not finish the interview. Please retry.');
      }
    }
  }, [cancelSpeech, dispatch, navigate, sessionId, stopRecording]);

  useEffect(() => {
    if (!warningModal?.final) return undefined;
    finalWarningTimerRef.current = setTimeout(() => finishSession(), 2500);
    return () => clearTimeout(finalWarningTimerRef.current);
  }, [warningModal, finishSession]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (endingRef.current || leavingTabRef.current || warningModalRef.current || suspendTabDetectionRef.current > 0 || Date.now() < ignoreTabEventsUntilRef.current) return;
        const now = Date.now();
        if (now - lastStrikeAtRef.current < 1000) return;
        lastStrikeAtRef.current = now;
        leavingTabRef.current = true;
        warningRef.current += 1;
        pendingWarningRef.current = warningRef.current;
        setWarningCount(warningRef.current);
        try { sessionStorage.setItem(strikeCountKey(sessionId), String(warningRef.current)); } catch { /* sessionStorage may be unavailable */ }
        stopRecording();
        cancelSpeech();
        return;
      }
      if (!leavingTabRef.current || endingRef.current || warningModalRef.current) return;
      leavingTabRef.current = false;
      const count = pendingWarningRef.current || warningRef.current;
      openWarningModal({ count, final: count >= 3 });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [stopRecording, cancelSpeech, sessionId]);

  const checkMicrophone = async () => {
    setCheckingMic(true);
    setMicCheckMessage('Checking microphone permission…');
    suspendTabDetectionRef.current += 1;
    try {
      const permission = await navigator.permissions?.query?.({ name: 'microphone' }).catch(() => null);
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        setMicStatus('unavailable');
        setMicCheckMessage('Voice recording is unavailable in this browser. You can continue with Text or Code answers.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMicStatus('granted');
      setMicCheckMessage(permission?.state === 'granted' ? 'Microphone is ready.' : 'Microphone permission is ready.');
      try { sessionStorage.setItem(micStatusKey(sessionId), 'granted'); } catch { /* sessionStorage may be unavailable */ }
    } catch {
      setMicStatus('denied');
      setMicCheckMessage('Microphone permission was denied or unavailable. Allow microphone access in your browser settings, then retry. You can continue with Text or Code.');
      try { sessionStorage.setItem(micStatusKey(sessionId), 'denied'); } catch { /* sessionStorage may be unavailable */ }
    } finally {
      setCheckingMic(false);
      ignoreTabEventsUntilRef.current = Math.max(ignoreTabEventsUntilRef.current, Date.now() + 1500);
      setTimeout(() => { suspendTabDetectionRef.current = Math.max(0, suspendTabDetectionRef.current - 1); }, 1500);
    }
  };

  const continueWithoutMicrophone = () => {
    setMicStatus('unavailable');
    setMicSetupComplete(true);
    setMicCheckMessage('Voice recording was skipped. Use Text or Code answers during this interview.');
    try { sessionStorage.setItem(micStatusKey(sessionId), 'unavailable'); } catch { /* sessionStorage may be unavailable */ }
  };

  const startRecording = async () => {
    setErrorMessage('');
    if (speaking) return;
    cancelSpeech();
    if (micStatus !== 'granted') {
      setErrorMessage('Microphone access is not ready. Use Text or Code, or retry the microphone check.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setErrorMessage('Voice recording is not supported in this browser. Try text or code, or use a supported browser.');
      return;
    }
    suspendTabDetectionRef.current += 1;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported?.('audio/webm') ? 'audio/webm' : undefined;
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      const recordingQuestionIndex = questionIndex;
      recorder.ondataavailable = (event) => { if (event.data?.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        if (chunksRef.current.length) {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          setAudioBlobs((current) => ({ ...current, [recordingQuestionIndex]: blob }));
          setDrafts((current) => ({
            ...current,
            [recordingQuestionIndex]: {
              ...createEmptyDraft(),
              ...(current[recordingQuestionIndex] || {}),
              audioBlob: blob,
            },
          }));
        }
      };
      recorder.start();
      setRecordingSeconds(0);
      setRecording(true);
      timerRef.current = setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000);
      maxTimerRef.current = setTimeout(() => stopRecording(), 180000);
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setErrorMessage('Microphone access was denied or unavailable. Check browser permissions, then retry.');
      setMicStatus('denied');
      try { sessionStorage.setItem(micStatusKey(sessionId), 'denied'); } catch { /* sessionStorage may be unavailable */ }
    } finally {
      ignoreTabEventsUntilRef.current = Math.max(ignoreTabEventsUntilRef.current, Date.now() + 1500);
      setTimeout(() => { suspendTabDetectionRef.current = Math.max(0, suspendTabDetectionRef.current - 1); }, 1500);
    }
  };

  const updateDraft = (field, value, index = questionIndex) => {
    setDrafts((current) => ({
      ...current,
      [index]: {
        ...createEmptyDraft(),
        ...(current[index] || {}),
        [field]: value,
      },
    }));
  };

  const submitCurrentAnswer = async (skip = false) => {
    if (submittingRef.current || endingRef.current || !currentQuestion || warningModal || exitModal) return;
    const submittedIndex = questionIndex;
    const hasText = Boolean((currentDraft?.text ?? '').trim());
    const hasCode = Boolean((currentDraft?.code ?? '').trim());
    if (!skip && !hasText && !hasCode && !currentAudio) {
      openActionModal('empty');
      return;
    }
    if (recording) stopRecording();
    cancelSpeech();
    submittingRef.current = true;
    setSubmitting(true);
    setErrorMessage('');
    setAnswerMessage('');
    const formData = new FormData();
    formData.append('questionIndex', String(submittedIndex));
    if (!skip) {
      if (hasText) formData.append('typedAnswer', currentDraft.text);
      if (hasCode) formData.append('code', currentDraft.code);
      if (currentAudio) formData.append('audioFile', currentAudio, 'answer.webm');
    }
    try {
      await dispatch(submitAnswer({ sessionId, formData })).unwrap();
      setAnswerMessage(skip ? 'Question skipped.' : 'Answer submitted.');
      setAudioBlobs((current) => { const next = { ...current }; delete next[submittedIndex]; return next; });
      updateDraft('audioBlob', null, submittedIndex);
      autoAdvanceTimerRef.current = setTimeout(() => {
        setSubmitting(false);
        submittingRef.current = false;
        setAnswerMessage('');
        setErrorMessage('');
        setRecordingSeconds(0);
        if (isLastQuestion) finishSession();
        else {
          setQuestionIndex(Math.min(submittedIndex + 1, questions.length - 1));
        }
      }, 850);
    } catch (error) {
      submittingRef.current = false;
      setSubmitting(false);
      setErrorMessage(typeof error === 'string' ? error : error?.message || 'Upload failed. Your draft is saved; retry when ready.');
    }
  };

  const exitToDashboard = () => {
    clearTimeout(autoAdvanceTimerRef.current);
    stopRecording();
    cancelSpeech();
    closeExitModal();
    navigate('/student');
  };

  const confirmSkip = () => {
    closeActionModal();
    submitCurrentAnswer(true);
  };

  const retryGeneration = async () => {
    setRetryingGeneration(true);
    setErrorMessage('');
    try {
      await dispatch(retryQuestionGeneration(sessionId)).unwrap();
      dispatch(getSessionById(sessionId));
    } catch (error) {
      setErrorMessage(typeof error === 'string' ? error : error?.message || 'Could not retry question generation.');
    } finally {
      setRetryingGeneration(false);
    }
  };

  if (!sessionMatches) return <div className="min-h-screen bg-[#050509] flex items-center justify-center text-white/60">{isLoading ? 'Loading interview…' : 'Loading interview…'}</div>;
  if (activeSession.status === 'failed') return <div className="min-h-screen bg-[#050509] flex flex-col items-center justify-center gap-4 p-6 text-center text-white"><p className="text-rose-200">AI is busy, please retry.</p><p className="max-w-sm text-sm text-white/45">Your session selections are saved. Retry question generation when you are ready.</p>{errorMessage && <p role="alert" className="text-sm text-rose-200">{errorMessage}</p>}<div className="flex gap-3"><button onClick={() => navigate('/student')} className="rounded-full border border-white/15 px-6 py-3 text-white/65">Back to interviews</button><button onClick={retryGeneration} disabled={retryingGeneration} className="rounded-full bg-teal-300 px-6 py-3 font-bold text-[#050509] disabled:opacity-50">{retryingGeneration ? 'Retrying…' : 'Retry'}</button></div></div>;
  if (!currentQuestion) return <div className="min-h-screen bg-[#050509] flex items-center justify-center text-white/60">Preparing your questions…</div>;
  if (!micSetupComplete) return <main className="flex min-h-screen items-center justify-center bg-[#050509] px-5 text-white"><section className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#0b0f18] p-7 text-center shadow-2xl sm:p-9"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-300/10 text-teal-100"><MicIcon /></div><p className="mt-5 text-[10px] font-bold uppercase tracking-[.22em] text-teal-200/65">Before question one</p><h1 className="mt-2 text-2xl font-bold">Check your microphone</h1><p className="mt-3 text-sm leading-6 text-white/50">We’ll check microphone access now so your interview isn’t interrupted by a permission prompt. You can still continue with typed or code answers if voice is unavailable.</p>{micCheckMessage && <p role="status" className={`mt-4 rounded-2xl border p-3 text-xs leading-5 ${micStatus === 'granted' ? 'border-teal-200/15 bg-teal-200/[0.05] text-teal-100/75' : micStatus === 'denied' ? 'border-rose-200/15 bg-rose-200/[0.05] text-rose-100/75' : 'border-white/10 bg-white/[.03] text-white/55'}`}>{micCheckMessage}</p>}<div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">{micStatus !== 'granted' && <button onClick={checkMicrophone} disabled={checkingMic} className="rounded-full bg-gradient-to-r from-teal-300 to-indigo-400 px-5 py-3 text-xs font-bold text-[#050509] disabled:opacity-50">{checkingMic ? 'Checking…' : micStatus === 'unchecked' ? 'Check microphone' : 'Retry microphone check'}</button>}{micStatus === 'granted' ? <button onClick={() => setMicSetupComplete(true)} className="rounded-full bg-gradient-to-r from-teal-300 to-indigo-400 px-5 py-3 text-xs font-bold text-[#050509]">Start interview</button> : <button onClick={continueWithoutMicrophone} disabled={checkingMic} className="rounded-full border border-white/10 px-5 py-3 text-xs font-semibold text-white/65 hover:text-white disabled:opacity-50">Continue with Text or Code</button>}</div></section></main>;

  const progress = ((questionIndex + 1) / questions.length) * 100;
  const formatTime = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const tabItems = [{ id: 'voice', label: 'Voice', hasContent: Boolean(currentAudio) }, { id: 'text', label: 'Text', hasContent: Boolean((currentDraft.text ?? '').trim()) }, ...(canUseCode ? [{ id: 'code', label: 'Code', hasContent: Boolean((currentDraft.code ?? '').trim()) }] : [])];

  return (
    <div className="min-h-screen bg-[#050509] text-white flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#080b13]/95 backdrop-blur-xl px-5 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex items-center gap-5">
          <div className="shrink-0"><p className="text-xs font-semibold text-white/70">Question {questionIndex + 1} of {questions.length}</p><p className="text-[10px] mt-1 text-white/35 truncate max-w-[150px]">{activeSession.jobRole || activeSession.role}</p></div>
          <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-teal-400 to-indigo-400 transition-all duration-500" style={{ width: `${progress}%` }} /></div>
          <div className="flex shrink-0 items-center gap-3">
            <span className={`hidden rounded-full border px-3 py-2 text-[10px] font-semibold sm:inline-flex ${warningCount ? 'border-amber-200/20 bg-amber-200/[0.06] text-amber-100' : 'border-white/[0.07] text-white/40'}`}>Warnings {warningCount}/3</span>
            <button onClick={openExitModal} disabled={ending} className="rounded-full border border-rose-200/20 bg-rose-200/[0.06] px-4 py-2 text-xs font-semibold text-rose-100/85 transition hover:border-rose-200/40 hover:bg-rose-200/10 hover:text-white disabled:opacity-40">End &amp; Submit Interview</button>
          </div>
        </div>
      </header>

      <main className="w-full max-w-4xl mx-auto flex-1 px-4 sm:px-8 py-8 sm:py-10">
        {failedQuestionIndex >= 0 && failedQuestionIndex !== questionIndex && <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/15 bg-amber-200/[0.05] px-4 py-3 text-xs text-amber-100/80"><span>Voice transcription failed for question {failedQuestionIndex + 1}. You can record it again.</span><button onClick={() => { setQuestionIndex(failedQuestionIndex); updateDraft('mode', 'voice', failedQuestionIndex); setAudioBlobs((current) => { const next = { ...current }; delete next[failedQuestionIndex]; return next; }); }} className="rounded-full border border-amber-100/20 px-3 py-1.5 font-semibold hover:bg-amber-100/10">Retry question</button></div>}
        <section className="text-center">
          <InterviewerAvatar designation={activeSession.interviewerDesignation || designationStyle.label} style={designationStyle} speaking={speaking} listening={recording} />
          <div className="mt-5 flex items-center justify-center gap-2 text-xs font-medium text-white/45">
            <span className={`h-2 w-2 rounded-full ${recording ? 'bg-rose-400 animate-pulse' : speaking ? 'bg-teal-300 animate-pulse' : 'bg-indigo-300'}`} />
            <span>{recording ? 'Listening…' : speaking ? 'Interviewer speaking…' : `AI Interviewer · ${activeSession.interviewerDesignation || designationStyle.label}`}</span>
          </div>
          <div className="mt-7 flex items-start justify-center gap-3 sm:gap-4">
            <h1 className="max-w-3xl text-2xl sm:text-3xl lg:text-4xl font-semibold leading-snug tracking-[-0.02em] text-white/95">{currentQuestion.questionText}</h1>
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button onClick={() => speakQuestion()} disabled={speaking || muted} title="Replay question" className="h-9 w-9 rounded-full border border-white/10 text-white/55 hover:text-teal-200 hover:border-teal-300/30 disabled:opacity-30" aria-label="Replay question"><ReplayIcon /></button>
            <button onClick={() => { cancelSpeech(); setMuted((value) => !value); }} title={muted ? 'Unmute interviewer' : 'Mute interviewer'} className={`h-9 w-9 rounded-full border border-white/10 hover:text-teal-200 ${muted ? 'text-teal-300 border-teal-300/30' : 'text-white/55'}`} aria-label={muted ? 'Unmute interviewer' : 'Mute interviewer'}><SpeakerIcon muted={muted} /></button>
            {currentQuestion.topic && <span className="ml-2 rounded-full border border-indigo-300/15 bg-indigo-300/[0.06] px-3 py-1.5 text-[10px] text-indigo-100/65">{currentQuestion.topic}</span>}
          </div>
        </section>

        <section className="mt-8 sm:mt-10 rounded-3xl border border-white/[0.09] bg-[#0b0f18] shadow-[0_24px_80px_rgba(0,0,0,.28)] overflow-hidden">
          <div className="flex items-center gap-1 border-b border-white/[0.07] px-4 sm:px-6 pt-3">
            {tabItems.map((tab) => <button key={tab.id} onClick={() => updateDraft('mode', tab.id)} className={`relative flex items-center gap-2 px-4 py-3 text-xs font-semibold transition-colors ${activeMode === tab.id ? 'text-teal-200' : 'text-white/40 hover:text-white/75'}`}>
              {tab.label}{tab.hasContent && <span className="h-1.5 w-1.5 rounded-full bg-indigo-300" />}
              {activeMode === tab.id && <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-teal-300" />}
            </button>)}
            {recording && <span className="ml-auto mr-2 text-[10px] uppercase tracking-widest text-rose-300">Recording</span>}
          </div>

          <div className="min-h-[250px] p-5 sm:p-7">
            {activeMode === 'voice' && <div className="flex min-h-[205px] flex-col items-center justify-center">
              {currentAudio ? <>
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-300/10 text-teal-200"><CheckIcon /></div>
                <p className="mt-4 text-sm font-medium text-white/80">Voice answer ready</p>
                <p className="mt-1 text-xs text-white/40">{formatTime(recordingSeconds)} recorded · saved in this tab until submitted</p>
                <button onClick={() => { setAudioBlobs((current) => { const next = { ...current }; delete next[questionIndex]; return next; }); updateDraft('audioBlob', null); setRecordingSeconds(0); setErrorMessage(''); }} className="mt-4 text-xs text-teal-200/70 hover:text-teal-100">Record again</button>
              </> : <>
                <button onClick={recording ? stopRecording : startRecording} disabled={speaking || submitting || ending || micStatus !== 'granted'} className={`group flex h-20 w-20 items-center justify-center rounded-full border transition-all disabled:cursor-not-allowed disabled:opacity-40 ${recording ? 'border-rose-300/50 bg-rose-400/15 text-rose-200 shadow-[0_0_35px_rgba(251,113,133,.18)]' : 'border-teal-200/20 bg-teal-300/10 text-teal-100 hover:border-teal-200/50 hover:bg-teal-300/20'}`} aria-label={recording ? 'Stop recording' : 'Start recording'}>
                  {recording ? <span className="h-5 w-5 rounded-md bg-rose-300" /> : <MicIcon />}
                </button>
                <p className="mt-4 text-sm font-semibold text-white/80">{recording ? 'Listening…' : speaking ? 'Wait until the question finishes' : micStatus === 'granted' ? 'Tap to answer by voice' : 'Microphone unavailable. Use Text or Code, or check microphone access.'}</p>
                {micStatus !== 'granted' && <button onClick={checkMicrophone} disabled={checkingMic} className="mt-2 text-xs text-teal-200/70 underline underline-offset-2 disabled:opacity-40">{checkingMic ? 'Checking microphone…' : 'Retry microphone check'}</button>}
                <p className={`mt-1 font-mono text-sm ${recording ? 'text-rose-200' : 'text-white/35'}`}>{formatTime(recordingSeconds)} <span className="font-sans text-[10px] text-white/25">/ 03:00</span></p>
                {recording && <button onClick={stopRecording} className="mt-3 rounded-full border border-white/10 px-4 py-2 text-xs text-white/55 hover:text-white">Stop recording</button>}
              </>}
            </div>}

            {activeMode === 'text' && <div className="min-h-[205px]">
              <label htmlFor="typed-answer" className="text-xs font-medium text-white/50">Type your answer</label>
              <textarea id="typed-answer" value={currentDraft.text} onChange={(event) => updateDraft('text', event.target.value)} maxLength={5000} placeholder="Explain your thinking in your own words…" className="mt-3 min-h-[160px] w-full resize-y rounded-2xl border border-white/10 bg-[#070a10] p-4 text-sm leading-6 text-white/85 outline-none placeholder:text-white/25 focus:border-teal-300/40" />
              <p className="mt-2 text-right text-[10px] text-white/30">{currentDraft.text.length.toLocaleString()} / 5,000</p>
            </div>}

            {activeMode === 'code' && canUseCode && <div className="overflow-hidden rounded-2xl border border-white/10">
              <div className="flex items-center justify-between border-b border-white/10 bg-[#080b12] px-4 py-3"><span className="text-[10px] uppercase tracking-widest text-white/35">Code editor</span><select aria-label="Programming language" value={language} onChange={(event) => setLanguage(event.target.value)} className="rounded-lg border border-white/10 bg-[#101622] px-3 py-2 text-xs text-teal-100 outline-none">{LANGUAGES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
              <MonacoEditor height="260px" language={language} theme="vs-dark" value={currentDraft.code} onChange={(value) => updateDraft('code', value || '')} options={{ minimap: { enabled: false }, fontSize: 13, lineNumbersMinChars: 3, scrollBeyondLastLine: false, padding: { top: 14 }, automaticLayout: true }} />
            </div>}
          </div>

          <div className="flex flex-col gap-3 border-t border-white/[0.07] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div className="min-h-5 text-xs">
              {errorMessage ? <p role="alert" className="text-rose-200">{errorMessage} {errorMessage.toLowerCase().includes('microphone') && <button onClick={startRecording} className="ml-1 underline underline-offset-2">Retry</button>}</p> : answerMessage ? <p className="text-teal-200">{answerMessage}</p> : currentQuestion.status === 'failed' ? <p className="text-amber-200">{currentQuestion.failureMessage || 'Your voice answer could not be processed. Please record it again.'}</p> : <p className="text-white/35">You can combine voice, text, and code for one answer.</p>}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <button onClick={() => openActionModal('skip')} disabled={submitting || ending} className="rounded-full px-4 py-2.5 text-xs font-semibold text-white/50 hover:text-white disabled:opacity-35">Skip question</button>
              <button onClick={() => submitCurrentAnswer(false)} disabled={submitting || ending || recording || speaking} className="min-w-36 rounded-full bg-gradient-to-r from-teal-300 to-indigo-400 px-5 py-2.5 text-xs font-bold text-[#050509] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45">{submitting ? 'Submitting…' : isLastQuestion ? 'Submit interview' : 'Submit answer'}</button>
            </div>
          </div>
        </section>
      </main>
      {warningModal && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"><section role="alertdialog" aria-modal="true" aria-labelledby="tab-warning-title" className="w-full max-w-md rounded-3xl border border-amber-200/20 bg-[#111521] p-6 shadow-[0_24px_100px_rgba(0,0,0,.7)] sm:p-8"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-300/10 text-amber-200"><WarningIcon /></div><h2 id="tab-warning-title" className="mt-5 text-center text-xl font-bold">{warningModal.final ? 'Final warning' : 'Tab switch detected'}</h2><p className="mt-3 text-center text-sm leading-6 text-white/65">{warningModal.final ? 'Tab switch detected (3 of 3). Switching tabs during the interview is treated as cheating. Your interview is ending and the report will open automatically.' : `Tab switch detected (${warningModal.count} of 3). Switching tabs during the interview is treated as cheating. After 3 warnings your interview will end automatically.`}</p><div className="mt-6 flex justify-center">{warningModal.final ? <button onClick={finishSession} disabled={ending} className="rounded-full bg-amber-200 px-5 py-3 text-xs font-bold text-[#15110a] disabled:opacity-50">Finish and view report</button> : <button onClick={closeWarningModal} className="rounded-full bg-amber-200 px-5 py-3 text-xs font-bold text-[#15110a]">I understand, continue</button>}</div></section></div>}
      {exitModal && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"><section role="dialog" aria-modal="true" aria-labelledby="exit-interview-title" className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#111521] p-6 shadow-[0_24px_100px_rgba(0,0,0,.7)] sm:p-8"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-teal-200/65">Interview progress</p><h2 id="exit-interview-title" className="mt-2 text-xl font-bold">End this interview?</h2><p className="mt-2 text-sm leading-6 text-white/55">{answeredCount} of {questions.length} questions answered · {remainingCount} remaining. Unanswered questions will be marked skipped and won’t affect your score.</p><div className="mt-6 grid gap-3"><button onClick={finishSession} disabled={ending} className="rounded-2xl bg-gradient-to-r from-teal-300 to-indigo-400 px-4 py-3 text-left text-sm font-bold text-[#050509] disabled:opacity-50"><span className="block">{ending ? 'Submitting…' : 'Submit interview and view report'}</span><span className="mt-1 block text-xs font-medium text-[#101322]/70">Finish now and open your report</span></button><button onClick={exitToDashboard} disabled={ending} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left text-sm font-semibold text-white/85 hover:border-teal-200/25 disabled:opacity-50"><span className="block">Exit to dashboard (resume later)</span><span className="mt-1 block text-xs font-normal text-white/45">Keep submitted answers and drafts available</span></button><button onClick={closeExitModal} disabled={ending} className="rounded-full px-4 py-2 text-xs font-semibold text-white/50 hover:text-white">Cancel</button></div></section></div>}
      {actionModal && <div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"><section role="alertdialog" aria-modal="true" aria-labelledby="skip-question-title" className="w-full max-w-md rounded-3xl border border-white/10 bg-[#111521] p-6 shadow-[0_24px_100px_rgba(0,0,0,.7)] sm:p-8"><h2 id="skip-question-title" className="text-xl font-bold">{actionModal === 'empty' ? 'Submit without an answer?' : 'Skip this question?'}</h2><p className="mt-3 text-sm leading-6 text-white/55">This question will be marked not answered and will not count against your score. You can continue to the next question.</p><div className="mt-6 flex justify-end gap-3"><button onClick={closeActionModal} className="rounded-full border border-white/10 px-4 py-2.5 text-xs font-semibold text-white/55 hover:text-white">Keep working</button><button onClick={confirmSkip} className="rounded-full bg-gradient-to-r from-teal-300 to-indigo-400 px-5 py-2.5 text-xs font-bold text-[#050509]">Skip question</button></div></section></div>}
    </div>
  );
};

const InterviewerAvatar = ({ designation, style, speaking, listening }) => <div className="relative mx-auto h-36 w-36 sm:h-40 sm:w-40">
  <span className={`absolute inset-1 rounded-full border ${speaking || listening ? 'avatar-orbit-active' : ''}`} style={{ borderColor: `${style.primary}35` }} />
  <span className="absolute inset-4 rounded-full blur-2xl opacity-25" style={{ background: `linear-gradient(135deg, ${style.primary}, ${style.secondary})` }} />
  <svg viewBox="0 0 160 160" className="relative h-full w-full" aria-label={`${designation} interviewer avatar`} role="img">
    <defs><linearGradient id="avatarFace" x1="0" y1="0" x2="1" y2="1"><stop stopColor={style.primary} /><stop offset="1" stopColor={style.secondary} /></linearGradient></defs>
    <circle cx="80" cy="80" r="66" fill="#101622" stroke={`${style.primary}55`} strokeWidth="1.5" />
    <path d="M39 137c5-22 20-34 41-34s36 12 41 34" fill="#222b3b" stroke={`${style.secondary}80`} strokeWidth="2" />
    <path d="M48 67c0-25 14-40 32-40s32 15 32 40v17c0 19-14 34-32 34S48 103 48 84V67Z" fill="url(#avatarFace)" />
    <path d="M47 66c2-28 17-42 35-42 18 0 31 12 34 34-10-2-19-8-25-17-8 11-24 18-44 18Z" fill="#182033" />
    <circle cx="68" cy="75" r="2.3" fill="#101622" /><circle cx="92" cy="75" r="2.3" fill="#101622" />
    {speaking ? <ellipse className="avatar-mouth" cx="80" cy="92" rx="6" ry="4" fill="#101622" /> : <path d="M73 92c4 4 10 4 14 0" fill="none" stroke="#101622" strokeWidth="2.3" strokeLinecap="round" />}
    <circle cx="48" cy="105" r="5" fill={style.primary} opacity=".45" />
    <circle cx="112" cy="105" r="5" fill={style.primary} opacity=".45" />
  </svg>
  {(speaking || listening) && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-[#101622] px-3 py-1 text-[9px] font-semibold text-teal-100">{listening ? 'Listening' : 'Speaking'}</span>}
</div>;

const MicIcon = () => <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/></svg>;
const CheckIcon = () => <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg>;
const ReplayIcon = () => <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11a9 9 0 1 1 2.6 6.4M3 4v7h7"/><path d="M12 7v5l3 2"/></svg>;
const SpeakerIcon = ({ muted }) => <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/>{muted ? <path d="m16 9 5 6m0-6-5 6"/> : <><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></>}</svg>;
const WarningIcon = () => <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2.8 19a1.4 1.4 0 0 0 1.2 2h16a1.4 1.4 0 0 0 1.2-2L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>;

export default InterviewRunner;
