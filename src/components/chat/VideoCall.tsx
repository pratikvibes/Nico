import { useState, useEffect, useRef } from "react";
import {
  Mic, MicOff, Camera, CameraOff, PhoneOff, Phone, PhoneIncoming,
  Video, Eye, FlipHorizontal, MoreVertical, Maximize2, Minimize2, GripHorizontal, Activity,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTurnServers } from "../TurnProviderAdmin";
import { AVATARS } from "./constants";

// ─── Floating Draggable Video Call ────────────────────────────────────────────
interface VideoCallProps {
  roomName: string;
  userName: string;
  otherName: string;
  isIncoming: boolean;
  onClose: () => void;
  onAccept?: () => void;
  isAdmin?: boolean;
}

export const VideoCallModal = ({ roomName, userName, otherName, isIncoming, onClose, onAccept, isAdmin = false }: VideoCallProps) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [hideLocal, setHideLocal] = useState(false);
  const [hideRemote, setHideRemote] = useState(false);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState("Connecting...");
  const [isExpanded, setIsExpanded] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [accepted, setAccepted] = useState(!isIncoming);
  const [showDebug, setShowDebug] = useState(false);
  const [debug, setDebug] = useState<{
    iceState: string; gatheringState: string; signalingState: string; connectionState: string;
    localCand: string; remoteCand: string; pairType: string; rtt: string;
    candidates: { type: string; protocol: string; address: string }[];
    lastError: string;
  }>({ iceState: "-", gatheringState: "-", signalingState: "-", connectionState: "-", localCand: "-", remoteCand: "-", pairType: "-", rtt: "-", candidates: [], lastError: "" });
  const callStartedAt = useRef<Date>(new Date());
  const [callDuration, setCallDuration] = useState("0:00");

  const dragRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: window.innerWidth - 220, y: 80 });
  const dragging = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });

  const onMouseDown = (e: React.MouseEvent) => {
    if (isExpanded) return;
    dragging.current = true;
    dragOffset.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    e.preventDefault();
  };
  const onTouchStart = (e: React.TouchEvent) => {
    if (isExpanded) return;
    dragging.current = true;
    dragOffset.current = { x: e.touches[0].clientX - pos.x, y: e.touches[0].clientY - pos.y };
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => { if (!dragging.current) return; setPos({ x: e.clientX - dragOffset.current.x, y: e.clientY - dragOffset.current.y }); };
    const onTouchMove = (e: TouchEvent) => { if (!dragging.current) return; setPos({ x: e.touches[0].clientX - dragOffset.current.x, y: e.touches[0].clientY - dragOffset.current.y }); };
    const onUp = () => { dragging.current = false; };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onTouchMove);
    window.addEventListener("touchend", onUp);
    return () => { window.removeEventListener("mousemove", onMouseMove); window.removeEventListener("mouseup", onUp); window.removeEventListener("touchmove", onTouchMove); window.removeEventListener("touchend", onUp); };
  }, []);

  const startLocalStream = async (facing: "user" | "environment") => {
    try {
      if (localStreamRef.current) localStreamRef.current.getTracks().forEach(t => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      return stream;
    } catch { setStatus("Camera access denied"); return null; }
  };

  const iceCandidateQueue = useRef<RTCIceCandidateInit[]>([]);
  const { iceServers, loading: turnLoading, error: turnError } = useTurnServers();

  useEffect(() => {
    if (turnError) setDebug(d => ({ ...d, lastError: "TURN config error: " + turnError }));
  }, [turnError]);

  const setupPeerConnection = (stream: MediaStream) => {
    const pc = new RTCPeerConnection({
      iceServers, iceTransportPolicy: "all", iceCandidatePoolSize: 10,
      bundlePolicy: "max-bundle", rtcpMuxPolicy: "require",
    });
    pcRef.current = pc;
    iceCandidateQueue.current = [];
    stream.getTracks().forEach(track => pc.addTrack(track, stream));

    pc.ontrack = (e) => {
      if (remoteVideoRef.current && e.streams[0]) {
        remoteVideoRef.current.srcObject = e.streams[0];
        setConnected(true); setStatus("Connected");
      }
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const cand = e.candidate.candidate || "";
        const m = cand.match(/typ (\w+)/);
        const proto = cand.match(/ (udp|tcp|tls) /i)?.[1] ?? "";
        const addr = cand.match(/ (\d+\.\d+\.\d+\.\d+|[a-f0-9:]+) \d+ typ/i)?.[1] ?? "";
        if (m) setDebug((d) => { const next = [...d.candidates, { type: m[1], protocol: proto, address: addr }].slice(-12); return { ...d, candidates: next, gatheringState: pc.iceGatheringState }; });
        channelRef.current?.send({ type: "broadcast", event: "ice", payload: { candidate: e.candidate.toJSON(), from: userName } });
      } else {
        setDebug((d) => ({ ...d, gatheringState: pc.iceGatheringState }));
      }
    };

    pc.onicegatheringstatechange = () => setDebug((d) => ({ ...d, gatheringState: pc.iceGatheringState }));
    pc.onsignalingstatechange = () => setDebug((d) => ({ ...d, signalingState: pc.signalingState }));
    pc.onicecandidateerror = (ev: any) => { setDebug((d) => ({ ...d, lastError: `ICE err ${ev?.errorCode ?? ""} ${ev?.errorText ?? ""} ${ev?.url ?? ""}`.trim() })); };

    pc.oniceconnectionstatechange = () => {
      setDebug((d) => ({ ...d, iceState: pc.iceConnectionState }));
      if (pc.iceConnectionState === "failed") { pc.restartIce(); setStatus("Reconnecting..."); }
      if (pc.iceConnectionState === "disconnected") {
        setStatus("Connection lost, retrying...");
        setTimeout(() => { if (pc.iceConnectionState === "disconnected") pc.restartIce(); }, 3000);
      }
    };

    pc.onconnectionstatechange = () => {
      setDebug((d) => ({ ...d, connectionState: pc.connectionState }));
      if (pc.connectionState === "connected") { setConnected(true); setStatus("Connected"); }
      if (pc.connectionState === "disconnected") { setConnected(false); setStatus("Reconnecting..."); }
      if (pc.connectionState === "failed") { setConnected(false); setStatus("Call failed — retrying..."); pc.restartIce(); }
    };

    return pc;
  };

  const drainIceQueue = async (pc: RTCPeerConnection) => {
    for (const c of iceCandidateQueue.current) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* ignore */ }
    }
    iceCandidateQueue.current = [];
  };

  useEffect(() => {
    if (!accepted) return;
    if (turnLoading) { setStatus("Loading call config..."); return; }
    const isCaller = !isIncoming;
    const init = async () => {
      const stream = await startLocalStream(facingMode);
      if (!stream) return;
      const channel = supabase.channel(roomName, { config: { broadcast: { self: false } } });
      channelRef.current = channel;

      channel
        .on("broadcast", { event: "offer" }, async ({ payload }) => {
          if (payload.from === userName) return;
          setStatus("Connecting...");
          const pc = pcRef.current || setupPeerConnection(stream);
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
            await drainIceQueue(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            channel.send({ type: "broadcast", event: "answer", payload: { answer: { type: answer.type, sdp: answer.sdp }, from: userName } });
          } catch (e) { console.error("offer handling error", e); }
        })
        .on("broadcast", { event: "answer" }, async ({ payload }) => {
          if (payload.from === userName) return;
          if (pcRef.current) {
            try {
              await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.answer));
              await drainIceQueue(pcRef.current);
            } catch (e) { console.error("answer handling error", e); }
          }
        })
        .on("broadcast", { event: "ice" }, async ({ payload }) => {
          if (payload.from === userName) return;
          if (!payload.candidate) return;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            try { await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)); } catch { /* ignore */ }
          } else {
            iceCandidateQueue.current.push(payload.candidate);
          }
        })
        .on("broadcast", { event: "hangup" }, ({ payload }) => { if (payload.from !== userName) onClose(); })
        .on("broadcast", { event: "ready" }, async ({ payload }) => {
          if (payload.from === userName) return;
          if (isCaller) {
            const pc = pcRef.current || setupPeerConnection(stream);
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              channel.send({ type: "broadcast", event: "offer", payload: { offer: { type: offer.type, sdp: offer.sdp }, from: userName } });
              setStatus("Ringing...");
            } catch (e) { console.error("offer creation error", e); }
          }
        })
        .subscribe(async (s) => {
          if (s === "SUBSCRIBED") {
            if (isCaller) {
              setStatus("Calling...");
              setTimeout(async () => {
                if (pcRef.current?.signalingState === "have-local-offer") return;
                const pc = setupPeerConnection(stream);
                try {
                  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
                  await pc.setLocalDescription(offer);
                  channel.send({ type: "broadcast", event: "offer", payload: { offer: { type: offer.type, sdp: offer.sdp }, from: userName } });
                } catch (e) { console.error("offer creation error", e); }
              }, 800);
            } else {
              setStatus("Connecting...");
              channel.send({ type: "broadcast", event: "ready", payload: { from: userName } });
              if (!pcRef.current) setupPeerConnection(stream);
            }
          }
        });
    };
    init();
    return () => {
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      pcRef.current?.close();
      pcRef.current = null;
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [accepted, turnLoading]);

  useEffect(() => {
    if (!accepted) return;
    callStartedAt.current = new Date();
    const id = setInterval(() => {
      const secs = Math.floor((Date.now() - callStartedAt.current.getTime()) / 1000);
      setCallDuration(`${Math.floor(secs / 60)}:${(secs % 60).toString().padStart(2, "0")}`);
    }, 1000);
    return () => clearInterval(id);
  }, [accepted]);

  useEffect(() => {
    if (!accepted) return;
    const id = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const stats = await pc.getStats();
        let pair: any = null;
        const locals: Record<string, any> = {};
        const remotes: Record<string, any> = {};
        stats.forEach((r: any) => {
          if (r.type === "candidate-pair" && (r.selected || r.nominated) && r.state === "succeeded") pair = r;
          if (r.type === "local-candidate") locals[r.id] = r;
          if (r.type === "remote-candidate") remotes[r.id] = r;
        });
        if (!pair) stats.forEach((r: any) => { if (r.type === "candidate-pair" && r.nominated) pair = pair || r; });
        const lc = pair ? locals[pair.localCandidateId] : null;
        const rc = pair ? remotes[pair.remoteCandidateId] : null;
        setDebug((d) => ({
          ...d,
          localCand: lc ? `${lc.candidateType}/${lc.protocol}` : "-",
          remoteCand: rc ? `${rc.candidateType}/${rc.protocol}` : "-",
          pairType: lc?.candidateType === "relay" || rc?.candidateType === "relay" ? "TURN relay" : (lc?.candidateType ?? "-"),
          rtt: pair?.currentRoundTripTime != null ? `${Math.round(pair.currentRoundTripTime * 1000)}ms` : "-",
        }));
      } catch { /* ignore */ }
    }, 2000);
    return () => clearInterval(id);
  }, [isAdmin, accepted]);

  const hangup = () => {
    channelRef.current?.send({ type: "broadcast", event: "hangup", payload: { from: userName } });
    onClose();
  };

  const toggleMic = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) { track.enabled = !track.enabled; setMicOn(track.enabled); }
  };
  const toggleCam = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) { track.enabled = !track.enabled; setCamOn(track.enabled); }
  };
  const flipCamera = async () => {
    const newFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(newFacing);
    const stream = await startLocalStream(newFacing);
    if (!stream || !pcRef.current) return;
    const videoTrack = stream.getVideoTracks()[0];
    const sender = pcRef.current.getSenders().find(s => s.track?.kind === "video");
    if (sender) sender.replaceTrack(videoTrack);
  };

  if (!accepted) {
    return (
      <div className="fixed z-[500]" style={{ bottom: 24, right: 24, width: 300 }}>
        <div className="relative bg-gradient-to-br from-gray-900/95 to-black/95 backdrop-blur-xl rounded-3xl p-5 flex flex-col items-center gap-4 shadow-2xl border border-white/10">
          <div className="relative">
            <div className="absolute inset-0 rounded-full bg-green-500/20 animate-ping scale-125" />
            <div className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-green-500/60 shadow-xl">
              {AVATARS[otherName]
                ? <img src={AVATARS[otherName]} className="w-full h-full object-cover" alt={otherName} />
                : <div className="w-full h-full bg-gradient-to-br from-green-400 to-blue-500 flex items-center justify-center text-2xl text-white font-bold">{otherName[0]}</div>
              }
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center shadow-lg">
              <PhoneIncoming className="w-3.5 h-3.5 text-white" />
            </div>
          </div>
          <div className="text-center">
            <p className="text-white font-bold text-base">{otherName}</p>
            <div className="flex items-center gap-1.5 justify-center mt-1">
              <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
              <p className="text-white/60 text-xs">Incoming video call</p>
              <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
          <div className="flex gap-4 w-full">
            <button onClick={onClose} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-all active:scale-95 shadow-lg">
              <PhoneOff className="w-4 h-4" /> Decline
            </button>
            <button onClick={() => { setAccepted(true); if (onAccept) onAccept(); }}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-green-500 hover:bg-green-400 text-white text-sm font-semibold transition-all active:scale-95 shadow-lg animate-pulse">
              <Phone className="w-4 h-4" /> Answer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const floatW = isExpanded ? Math.min(window.innerWidth - 24, 400) : 180;
  const floatH = isExpanded ? Math.min(window.innerHeight - 100, 500) : 280;
  const floatPos = isExpanded ? { x: (window.innerWidth - floatW) / 2, y: (window.innerHeight - floatH) / 2 } : pos;

  return (
    <div ref={dragRef} className="fixed z-[500] select-none"
      style={{ left: floatPos.x, top: floatPos.y, width: floatW, transition: isExpanded ? "all 0.3s ease" : "none" }}
      onMouseDown={onMouseDown} onTouchStart={onTouchStart} onDoubleClick={() => setIsExpanded(e => !e)}
    >
      <div className={`relative overflow-hidden shadow-2xl border border-white/10 ${isExpanded ? "rounded-3xl" : "rounded-2xl"}`} style={{ height: floatH }}>
        {/* Remote video */}
        <div className="absolute inset-0 bg-gray-900">
          {!hideRemote ? (
            <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center"><span className="text-white/30 text-xs">Remote hidden</span></div>
          )}
          {!connected && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 gap-2">
              <div className="w-10 h-10 rounded-full bg-green-500/20 border border-green-500/40 flex items-center justify-center animate-pulse">
                <Video className="w-5 h-5 text-green-400" />
              </div>
              <p className="text-white/70 text-xs">{status}</p>
            </div>
          )}
        </div>

        {/* Local video PiP */}
        {!hideLocal && (
          <div className="absolute top-2 right-2 z-10 w-14 h-14 rounded-full overflow-hidden border-2 border-white/30 shadow-lg">
            <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
          </div>
        )}

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-2 py-1.5 bg-gradient-to-b from-black/70 to-transparent">
          <div className="flex items-center gap-1.5">
            <div className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-green-400" : "bg-yellow-400"}`} />
            <span className="text-white/80 text-[10px] font-medium">{otherName}</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setIsExpanded(e => !e)} className="w-5 h-5 flex items-center justify-center text-white/60 hover:text-white transition-colors">
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button onClick={(e) => { e.stopPropagation(); setShowExtras(x => !x); }} className="w-5 h-5 flex items-center justify-center text-white/60 hover:text-white transition-colors">
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 3-dots extras menu */}
        {showExtras && (
          <div className="absolute top-8 right-2 z-20 bg-black/90 border border-white/10 rounded-xl p-2 flex flex-col gap-1.5 shadow-xl min-w-[130px]" onClick={e => e.stopPropagation()}>
            <button onClick={() => { setHideLocal(h => !h); setShowExtras(false); }} className="text-[11px] text-white/80 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10 text-left transition-colors flex items-center gap-2">
              <Eye className="w-3.5 h-3.5" /> {hideLocal ? "Show my cam" : "Hide my cam"}
            </button>
            <button onClick={() => { setHideRemote(h => !h); setShowExtras(false); }} className="text-[11px] text-white/80 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10 text-left transition-colors flex items-center gap-2">
              <Eye className="w-3.5 h-3.5" /> {hideRemote ? "Show their cam" : "Hide their cam"}
            </button>
            <button onClick={() => { flipCamera(); setShowExtras(false); }} className="text-[11px] text-white/80 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10 text-left transition-colors flex items-center gap-2">
              <FlipHorizontal className="w-3.5 h-3.5" /> Flip camera
            </button>
            <button onClick={() => { setShowDebug(d => !d); setShowExtras(false); }} className="text-[11px] text-white/80 hover:text-white px-2 py-1 rounded-lg hover:bg-white/10 text-left transition-colors flex items-center gap-2">
              <Activity className="w-3.5 h-3.5" /> {showDebug ? "Hide status" : "Call Status"}
            </button>
          </div>
        )}

        {/* Call Status overlay */}
        {showDebug && (() => {
          const rttMs = debug.rtt !== "-" ? parseInt(debug.rtt) : null;
          const quality = rttMs === null ? "—" : rttMs < 80 ? "Excellent" : rttMs < 180 ? "Good" : rttMs < 400 ? "Fair" : "Poor";
          const qualityColor = rttMs === null ? "text-white/40" : rttMs < 80 ? "text-green-400" : rttMs < 180 ? "text-emerald-400" : rttMs < 400 ? "text-yellow-400" : "text-red-400";
          const connType = debug.pairType === "TURN relay" ? "TURN relay" : debug.pairType !== "-" ? "Direct (P2P)" : "Connecting…";
          const connTypeColor = debug.pairType === "TURN relay" ? "text-orange-300" : debug.pairType !== "-" ? "text-green-400" : "text-white/40";
          const iceLabel: Record<string, string> = { "new": "Starting", "checking": "Checking routes", "connected": "Connected", "completed": "Stable", "failed": "Failed", "disconnected": "Reconnecting", "closed": "Ended" };
          const startTimeLabel = callStartedAt.current.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          return (
            <div className="absolute left-2 right-2 top-9 z-30 rounded-xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()} style={{ background: "rgba(10,6,20,0.96)", border: "1px solid rgba(255,255,255,0.1)" }}>
              <div className="flex items-center justify-between px-3 py-2 border-b border-white/8">
                <span className="text-[11px] font-semibold text-white/70 uppercase tracking-widest">Call Status</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-white/30">started {startTimeLabel}</span>
                  <button onClick={e => { e.stopPropagation(); setShowDebug(false); }} className="w-5 h-5 flex items-center justify-center rounded-full hover:bg-white/20 text-white/50 hover:text-white transition-colors text-[14px] leading-none" aria-label="Close call status">×</button>
                </div>
              </div>
              <div className="px-3 py-2.5 space-y-2">
                <div className="flex justify-between items-center"><span className="text-[11px] text-white/40">Duration</span><span className="text-[11px] font-mono text-white font-semibold">{callDuration}</span></div>
                <div className="flex justify-between items-center"><span className="text-[11px] text-white/40">Status</span><span className="text-[11px] text-white">{iceLabel[debug.iceState] ?? status}</span></div>
                <div className="flex justify-between items-center"><span className="text-[11px] text-white/40">Connection</span><span className={`text-[11px] font-medium ${connTypeColor}`}>{connType}</span></div>
                <div className="flex justify-between items-center"><span className="text-[11px] text-white/40">Ping</span><span className="text-[11px] text-white">{debug.rtt !== "-" ? debug.rtt : "—"}</span></div>
                <div className="flex justify-between items-center"><span className="text-[11px] text-white/40">Quality</span><span className={`text-[11px] font-semibold ${qualityColor}`}>{quality}</span></div>
                {debug.lastError && <div className="pt-1 border-t border-white/8 text-[10px] text-red-400 break-all leading-relaxed">{debug.lastError}</div>}
              </div>
            </div>
          );
        })()}

        {/* Bottom controls */}
        <div className="absolute bottom-0 left-0 right-0 z-10 pb-3 pt-2 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-center gap-3">
          <button onClick={toggleMic} className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition-all shadow ${micOn ? "bg-white/20 hover:bg-white/30" : "bg-red-600"}`}>
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <button onClick={hangup} className="w-11 h-11 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-white transition-all shadow-lg active:scale-95">
            <PhoneOff className="w-5 h-5" />
          </button>
          <button onClick={toggleCam} className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition-all shadow ${camOn ? "bg-white/20 hover:bg-white/30" : "bg-red-600"}`}>
            {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
          </button>
        </div>

        {!isExpanded && (
          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-10">
            <GripHorizontal className="w-4 h-4 text-white/20" />
          </div>
        )}
      </div>
      <p className="text-center text-[9px] text-white/30 mt-0.5 pointer-events-none">Double-tap to expand</p>
    </div>
  );
};

// ─── Incoming Call Banner ─────────────────────────────────────────────────────
export const IncomingCallBanner = ({ callerName, onAccept, onDecline }: { callerName: string; onAccept: () => void; onDecline: () => void }) => (
  <div className="fixed z-[490] bottom-6 right-6 w-72 animate-slide-up">
    <div className="bg-gray-900/95 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl p-4 flex items-center gap-3">
      <div className="relative shrink-0">
        <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-green-500/60">
          {AVATARS[callerName]
            ? <img src={AVATARS[callerName]} className="w-full h-full object-cover" alt={callerName} />
            : <div className="w-full h-full bg-gradient-to-br from-green-400 to-blue-500 flex items-center justify-center text-lg font-bold text-white">{callerName[0]}</div>
          }
        </div>
        <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-green-500 rounded-full flex items-center justify-center animate-pulse">
          <PhoneIncoming className="w-3 h-3 text-white" />
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-white font-semibold text-sm truncate">{callerName}</p>
        <p className="text-white/50 text-xs">Incoming video call...</p>
      </div>
      <div className="flex gap-2 shrink-0">
        <button onClick={onDecline} className="w-9 h-9 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-white transition-all active:scale-95 shadow">
          <PhoneOff className="w-4 h-4" />
        </button>
        <button onClick={onAccept} className="w-9 h-9 rounded-full bg-green-500 hover:bg-green-400 flex items-center justify-center text-white transition-all active:scale-95 shadow animate-pulse">
          <Phone className="w-4 h-4" />
        </button>
      </div>
    </div>
  </div>
);
