import React, { useEffect, useRef, useState } from 'react';
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, Shield } from 'lucide-react';
import type { Socket } from 'socket.io-client';

export interface ActiveCallSession {
  roomId: string;
  peerId: string;
  peerName: string;
  callType: 'video' | 'audio';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connected' | 'ended';
}

interface CallModalProps {
  call: ActiveCallSession;
  socket: Socket | null;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
}

export const CallModal: React.FC<CallModalProps> = ({
  call,
  socket,
  onAccept,
  onReject,
  onEnd
}) => {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(call.callType === 'video');
  const [elapsed, setElapsed] = useState(0);
  const [mediaStatus, setMediaStatus] = useState<string>('Starting your private call...');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (call.status !== 'connected') return;
    const timer = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [call.status]);

  useEffect(() => {
    const activeSocket = socket;
    if (!activeSocket || call.status !== 'connected') return;

    let cancelled = false;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        activeSocket.emit('webrtc:ice-candidate', {
          targetUserId: call.peerId,
          candidate: e.candidate,
          roomId: call.roomId
        });
      }
    };

    pc.ontrack = (e) => {
      if (remoteVideoRef.current && e.streams[0]) {
        remoteVideoRef.current.srcObject = e.streams[0];
        setMediaStatus('Connected');
      }
    };

    async function startMedia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.callType === 'video'
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
        setMediaStatus('Call connected');
      } catch {
        setMediaStatus('Camera or mic not available — audio/chat ready');
      }

      if (call.direction === 'outgoing') {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        activeSocket?.emit('webrtc:offer', {
          targetUserId: call.peerId,
          offer,
          roomId: call.roomId
        });
      }
    }

    const handleOffer = async ({ fromUserId, offer, roomId }: any) => {
      if (roomId !== call.roomId || fromUserId !== call.peerId) return;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      activeSocket.emit('webrtc:answer', {
        targetUserId: call.peerId,
        answer,
        roomId: call.roomId
      });
    };

    const handleAnswer = async ({ fromUserId, answer, roomId }: any) => {
      if (roomId !== call.roomId || fromUserId !== call.peerId) return;
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
    };

    const handleIce = async ({ fromUserId, candidate, roomId }: any) => {
      if (roomId !== call.roomId || fromUserId !== call.peerId) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    };

    activeSocket.on('webrtc:offer', handleOffer);
    activeSocket.on('webrtc:answer', handleAnswer);
    activeSocket.on('webrtc:ice-candidate', handleIce);

    startMedia();

    return () => {
      cancelled = true;
      activeSocket.off('webrtc:offer', handleOffer);
      activeSocket.off('webrtc:answer', handleAnswer);
      activeSocket.off('webrtc:ice-candidate', handleIce);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      pc.close();
    };
  }, [call.status, call.roomId, call.peerId, call.direction, call.callType, socket]);

  const toggleMic = () => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => { t.enabled = !micOn; });
    }
    setMicOn(!micOn);
  };

  const toggleCam = () => {
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => { t.enabled = !camOn; });
    }
    setCamOn(!camOn);
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-2 sm:items-center sm:p-4">
      <div className="max-h-[calc(100dvh-1rem)] w-full max-w-xl overflow-y-auto rounded-2xl border border-gray-800 bg-[#111827] text-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-800 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold">
            <Shield className="w-4 h-4" />
            <span>End-to-End Encrypted Legal Call</span>
          </div>
          <span className="text-xs font-mono text-gray-400">
            {call.status === 'connected' ? formatDuration(elapsed) : call.status.toUpperCase()}
          </span>
        </div>

        {/* Body */}
        <div className="flex flex-col items-center space-y-5 p-4 sm:p-6">
          {call.status === 'connected' && call.callType === 'video' ? (
            <div className="relative w-full h-64 bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center">
              <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="w-16 h-16 rounded-full bg-blue-600/30 border border-blue-500 flex items-center justify-center text-2xl font-bold">
                  {call.peerName.charAt(0)}
                </div>
                <span className="text-sm font-bold mt-2">{call.peerName}</span>
                <span className="text-[11px] text-gray-400 mt-0.5">{mediaStatus}</span>
              </div>
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="absolute bottom-3 right-3 w-28 h-20 rounded-lg bg-black border border-gray-700 object-cover"
              />
            </div>
          ) : (
            <div className="py-8 flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 rounded-full bg-blue-600/20 border-2 border-blue-500 flex items-center justify-center text-3xl font-bold text-blue-400 animate-pulse">
                {call.peerName.charAt(0)}
              </div>
              <h3 className="text-lg font-bold">{call.peerName}</h3>
              <p className="text-xs text-gray-400">
                {call.status === 'ringing' && call.direction === 'incoming'
                  ? `Incoming ${call.callType} consultation call...`
                  : call.status === 'ringing'
                  ? `Calling ${call.peerName}...`
                  : mediaStatus}
              </p>
            </div>
          )}

          {/* Controls */}
          {call.status === 'ringing' && call.direction === 'incoming' ? (
            <div className="flex items-center gap-4">
              <button
                onClick={onReject}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-full text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Decline</span>
              </button>
              <button
                onClick={onAccept}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>Accept Call</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                onClick={toggleMic}
                className={`p-3 rounded-full border cursor-pointer transition-colors ${
                  micOn ? 'bg-gray-800 border-gray-700 text-white' : 'bg-red-600 border-red-600 text-white'
                }`}
                title={micOn ? 'Mute Mic' : 'Unmute Mic'}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>

              {call.callType === 'video' && (
                <button
                  onClick={toggleCam}
                  className={`p-3 rounded-full border cursor-pointer transition-colors ${
                    camOn ? 'bg-gray-800 border-gray-700 text-white' : 'bg-red-600 border-red-600 text-white'
                  }`}
                  title={camOn ? 'Turn Off Camera' : 'Turn On Camera'}
                >
                  {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                </button>
              )}

              <button
                onClick={onEnd}
                className="px-5 py-3 bg-red-600 hover:bg-red-700 text-white rounded-full text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End Call</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
