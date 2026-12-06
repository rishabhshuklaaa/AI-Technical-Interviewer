
import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { getSessionById, getSessions, socketUpdateSession } from '../features/sessions/sessionSlice';
import { useNavigate } from 'react-router-dom';
import io from 'socket.io-client';

const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace('/api', '');

const useSocket = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const socketRef = useRef(null);

  useEffect(() => {
    if (user && user._id) {
      
      const socket = io(BACKEND_URL, {
        auth: { token: user.token },
        transports: ['websocket'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        console.log('Socket.io connected:', socket.id);
      });

      socket.on('disconnect', () => {
        console.log('Socket.io disconnected.');
      });

      socket.on('sessionUpdate', (payload) => {
        console.log('Real-time Session Update:', payload.status);
        
        dispatch(socketUpdateSession(payload));
        if (payload.status === 'GENERATION_FAILED') dispatch(getSessions());
        if (['QUESTION_EVALUATED', 'SESSION_COMPLETED', 'REPORT_READY', 'REPORT_FAILED', 'EVALUATION_PENDING', 'TRANSCRIPTION_FAILED'].includes(payload.status)) {
          dispatch(getSessionById(payload.sessionId));
        }
        if (payload.status === 'QUESTIONS_READY') {
            navigate(`/interview/${payload.sessionId}`);
        }
      });

     
      return () => {
        socket.disconnect();
      };
    }
  }, [user, dispatch, navigate]); 

  return socketRef.current;
};

export default useSocket;
