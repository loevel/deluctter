import React, { useEffect, useRef, useState } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, FunctionDeclaration, Type } from "@google/genai";
import { Mic, MicOff, Video, X, Sparkles, Loader2, Wand2, Scan, Eye, Download, Move } from 'lucide-react';
import { ai, generateVisualSuggestion } from '../services/geminiService';

interface LiveSessionProps {
  onClose: () => void;
}

interface HighlightBox {
  label: string;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

const LiveSession: React.FC<LiveSessionProps> = ({ onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error' | 'closed'>('connecting');
  const [visualSuggestion, setVisualSuggestion] = useState<string | null>(null);
  const [isGeneratingVisual, setIsGeneratingVisual] = useState(false);
  const [highlights, setHighlights] = useState<HighlightBox[]>([]);
  
  // Draggable Suggestion State
  const [suggestionOffset, setSuggestionOffset] = useState({ x: 0, y: 0 });
  const [isDraggingSuggestion, setIsDraggingSuggestion] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const initialOffsetRef = useRef({ x: 0, y: 0 });

  // Transcriptions
  const [userTranscript, setUserTranscript] = useState('');
  const [aiTranscript, setAiTranscript] = useState('');

  // Visual Feedback State
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const userSpeakingTimeoutRef = useRef<any>(null);
  
  // Audio Context Refs
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  
  // Frame capture
  const lastFrameBase64Ref = useRef<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cleanup = () => {};

    const startSession = async () => {
      try {
        // 1. Request Media Permissions
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    sampleRate: 16000
                },
                video: { 
                    facingMode: 'environment',
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }
            });
        } catch (err) {
            console.warn("Back camera failed, falling back", err);
            stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    sampleRate: 16000
                },
                video: true
            });
        }
        
        streamRef.current = stream;

        // 2. Setup Video Preview
        if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(e => console.error("Video play error:", e));
        }

        // 3. Setup Audio Contexts
        inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

        // 4. Tool Definitions
        const suggestTool: FunctionDeclaration = {
          name: 'render_suggestion',
          description: 'Generate a photorealistic visual suggestion of the room with specific changes. Use this when you have a concrete design idea to show the user.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              description: {
                type: Type.STRING,
                description: 'A visual description of the new room arrangement.'
              }
            },
            required: ['description']
          }
        };

        const highlightTool: FunctionDeclaration = {
            name: 'highlight_objects',
            description: 'Highlight specific objects in the video feed to point them out to the user (e.g. "this pile here").',
            parameters: {
              type: Type.OBJECT,
              properties: {
                objects: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      ymin: { type: Type.NUMBER, description: "Top coordinate (0-100)" },
                      xmin: { type: Type.NUMBER, description: "Left coordinate (0-100)" },
                      ymax: { type: Type.NUMBER, description: "Bottom coordinate (0-100)" },
                      xmax: { type: Type.NUMBER, description: "Right coordinate (0-100)" },
                    }
                  }
                }
              },
              required: ['objects']
            }
          };

        // 5. Connect to Gemini Live
        sessionPromiseRef.current = ai.live.connect({
          model: 'gemini-2.5-flash-native-audio-preview-09-2025',
          callbacks: {
            onopen: async () => {
              setStatus('connected');
              
              if (!inputAudioContextRef.current) return;

              const source = inputAudioContextRef.current.createMediaStreamSource(stream);
              const scriptProcessor = inputAudioContextRef.current.createScriptProcessor(4096, 1, 1);
              
              scriptProcessor.onaudioprocess = (e) => {
                if (isMuted) return; 
                const inputData = e.inputBuffer.getChannelData(0);
                const pcmBlob = createBlob(inputData);
                sessionPromiseRef.current?.then(session => {
                  session.sendRealtimeInput({ media: pcmBlob });
                });
              };
              
              source.connect(scriptProcessor);
              scriptProcessor.connect(inputAudioContextRef.current.destination);
            },
            onmessage: async (message: LiveServerMessage) => {
              // Transcriptions
              if (message.serverContent?.outputTranscription?.text) {
                 setAiTranscript(prev => prev + message.serverContent?.outputTranscription?.text);
              }
              if (message.serverContent?.inputTranscription?.text) {
                 setUserTranscript(prev => prev + message.serverContent?.inputTranscription?.text);
                 
                 // TRIGGER VISUAL FEEDBACK
                 setIsUserSpeaking(true);
                 if (userSpeakingTimeoutRef.current) clearTimeout(userSpeakingTimeoutRef.current);
                 userSpeakingTimeoutRef.current = setTimeout(() => setIsUserSpeaking(false), 1000);
              }
              if (message.serverContent?.turnComplete) {
                 setTimeout(() => {
                    setUserTranscript('');
                    setAiTranscript('');
                    setHighlights([]); // Clear highlights on turn end
                 }, 4000); 
              }

              // Audio
              const audioData = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
              if (audioData && outputAudioContextRef.current) {
                const ctx = outputAudioContextRef.current;
                nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
                
                const audioBuffer = await decodeAudioData(decode(audioData), ctx, 24000, 1);
                
                const source = ctx.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(ctx.destination);
                source.addEventListener('ended', () => sourcesRef.current.delete(source));
                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += audioBuffer.duration;
                sourcesRef.current.add(source);
              }
              
              if (message.serverContent?.interrupted) {
                sourcesRef.current.forEach(s => s.stop());
                sourcesRef.current.clear();
                nextStartTimeRef.current = 0;
                setAiTranscript('');
                setHighlights([]);
              }

              // Tool Calls
              if (message.toolCall) {
                for (const fc of message.toolCall.functionCalls) {
                  
                  if (fc.name === 'highlight_objects') {
                     const objs = (fc.args as any).objects;
                     if (objs && Array.isArray(objs)) {
                         setHighlights(objs);
                         sessionPromiseRef.current?.then(session => {
                             session.sendToolResponse({
                               functionResponses: {
                                 id: fc.id,
                                 name: fc.name,
                                 response: { result: "Objects highlighted on user screen." }
                               }
                             });
                          });
                     }
                  } else if (fc.name === 'render_suggestion' && lastFrameBase64Ref.current) {
                    setIsGeneratingVisual(true);
                    setVisualSuggestion(null); 
                    // Reset position on new suggestion
                    setSuggestionOffset({ x: 0, y: 0 });
                    
                    const desc = (fc.args as any).description;
                    
                    try {
                      const newImage = await generateVisualSuggestion(lastFrameBase64Ref.current, desc);
                      setVisualSuggestion(newImage);
                      
                      sessionPromiseRef.current?.then(session => {
                         session.sendToolResponse({
                           functionResponses: {
                             id: fc.id,
                             name: fc.name,
                             response: { result: "Visual suggestion created and displayed." }
                           }
                         });
                      });
                    } catch (e) {
                      console.error(e);
                       sessionPromiseRef.current?.then(session => {
                         session.sendToolResponse({
                           functionResponses: {
                             id: fc.id,
                             name: fc.name,
                             response: { error: "Failed to generate visual." }
                           }
                         });
                      });
                    } finally {
                      setIsGeneratingVisual(false);
                    }
                  }
                }
              }
            },
            onclose: () => setStatus('closed'),
            onerror: (err) => {
                console.error("Gemini Error:", err);
                setStatus('error');
            }
          },
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
            },
            inputAudioTranscription: {}, 
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: [suggestTool, highlightTool] }],
            systemInstruction: `You are a real-time decluttering assistant. You see the user's room video feed.
1. Be highly interactive and fast.
2. Use the 'highlight_objects' tool FREQUENTLY to point out clutter or items you are discussing. Use coordinates 0-100.
3. Suggest simple, immediate actions (e.g., "Move that box to the left").
4. If you have a big idea, say "Let me visualize that" and use 'render_suggestion'.
5. Keep sentences short.`
          }
        });

        // 6. Video Frame Loop
        const videoInterval = setInterval(async () => {
          if (!videoRef.current || !canvasRef.current || status === 'closed') return;
          
          const canvas = canvasRef.current;
          const video = videoRef.current;
          
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth * 0.5; 
            canvas.height = video.videoHeight * 0.5;
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const base64 = canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
                lastFrameBase64Ref.current = base64; 
                
                sessionPromiseRef.current?.then(session => {
                    session.sendRealtimeInput({
                        media: {
                            mimeType: 'image/jpeg',
                            data: base64
                        }
                    });
                });
            }
          }
        }, 800); 

        cleanup = () => {
          clearInterval(videoInterval);
          if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
          }
          if (userSpeakingTimeoutRef.current) clearTimeout(userSpeakingTimeoutRef.current);
          inputAudioContextRef.current?.close();
          outputAudioContextRef.current?.close();
        };

      } catch (e) {
        console.error("Failed to start live session", e);
        setStatus('error');
      }
    };

    startSession();
    return cleanup;
  }, []);

  // Dragging Logic
  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    setIsDraggingSuggestion(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    initialOffsetRef.current = { ...suggestionOffset };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingSuggestion) return;
    e.preventDefault();
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setSuggestionOffset({
        x: initialOffsetRef.current.x + dx,
        y: initialOffsetRef.current.y + dy
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDraggingSuggestion(false);
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  };

  // Helper functions
  function createBlob(data: Float32Array) {
    const l = data.length;
    const int16 = new Int16Array(l);
    for (let i = 0; i < l; i++) {
      int16[i] = data[i] * 32768;
    }
    return {
      data: btoa(String.fromCharCode(...new Uint8Array(int16.buffer))),
      mimeType: 'audio/pcm;rate=16000',
    };
  }

  function decode(base64: string) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }

  async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number) {
     const dataInt16 = new Int16Array(data.buffer);
     const frameCount = dataInt16.length / numChannels;
     const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
     for (let channel = 0; channel < numChannels; channel++) {
       const channelData = buffer.getChannelData(channel);
       for (let i = 0; i < frameCount; i++) {
         channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
       }
     }
     return buffer;
  }

  return (
    <div className="fixed inset-0 bg-stone-900 z-50 flex flex-col text-white overflow-hidden h-[100dvh]">
      {/* Main Camera View */}
      <div className="relative flex-1 bg-black overflow-hidden">
        <video 
          ref={videoRef} 
          className="absolute inset-0 w-full h-full object-cover z-0"
          muted 
          playsInline 
        />
        <canvas ref={canvasRef} className="hidden" />
        
        {/* Scanning Effect (Optional: adds "active" feel) */}
        {status === 'connected' && (
           <div className="absolute inset-0 pointer-events-none opacity-20 bg-[linear-gradient(transparent_0%,rgba(16,185,129,0.1)_50%,transparent_100%)] bg-[length:100%_200%] animate-scan z-10" />
        )}

        {/* Subtitles */}
        <div className="absolute bottom-32 left-0 right-0 px-6 flex flex-col gap-3 pointer-events-none z-30 items-center md:items-stretch">
           {aiTranscript && (
             <div className="self-center md:self-start max-w-[90%] md:max-w-[60%] bg-black/40 backdrop-blur-md text-emerald-300 px-5 py-3 rounded-2xl text-lg font-medium shadow-lg animate-fade-in-up border border-white/5">
                {aiTranscript}
             </div>
           )}
           {userTranscript && (
             <div className="self-center md:self-end max-w-[90%] md:max-w-[60%] bg-white/10 backdrop-blur-md text-white px-5 py-3 rounded-2xl text-lg shadow-lg animate-fade-in-up border border-white/5">
                {userTranscript}
             </div>
           )}
        </div>
        
        {/* Visual Suggestion Overlay - Draggable */}
        {visualSuggestion && (
            <div 
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="absolute w-40 md:w-64 aspect-square md:aspect-video rounded-2xl border-2 border-white/20 shadow-2xl overflow-hidden bg-black z-30 group animate-scale-in cursor-move touch-none"
                style={{
                    top: '5rem', // Default position equivalent to top-20
                    right: '1rem', // Default position equivalent to right-4
                    transform: `translate(${suggestionOffset.x}px, ${suggestionOffset.y}px)`,
                    transition: isDraggingSuggestion ? 'none' : 'transform 0.1s ease-out'
                }}
            >
                <img src={visualSuggestion} alt="AI Suggestion" className="w-full h-full object-cover pointer-events-none" />
                
                {/* Save Button */}
                <button 
                   onClick={(e) => {
                     e.stopPropagation();
                     const link = document.createElement('a');
                     link.href = visualSuggestion;
                     link.download = `declutter-suggestion-${Date.now()}.png`;
                     document.body.appendChild(link);
                     link.click();
                     document.body.removeChild(link);
                   }}
                   onPointerDown={(e) => e.stopPropagation()} 
                   className="absolute top-2 left-2 p-1.5 bg-black/60 hover:bg-emerald-600 backdrop-blur-sm rounded-full text-white opacity-0 group-hover:opacity-100 transition-all shadow-sm transform hover:scale-110"
                   title="Save suggestion"
                >
                    <Download className="w-4 h-4" />
                </button>

                {/* Close Button */}
                <button 
                   onClick={(e) => {
                       e.stopPropagation();
                       setVisualSuggestion(null);
                   }}
                   onPointerDown={(e) => e.stopPropagation()}
                   className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-red-500/80 backdrop-blur-sm rounded-full text-white opacity-0 group-hover:opacity-100 transition-all shadow-sm"
                >
                    <X className="w-4 h-4" />
                </button>
                
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-center pointer-events-none flex items-center justify-center gap-1.5">
                    <Move className="w-3 h-3 text-emerald-300 opacity-70" />
                    <span className="text-xs font-medium text-emerald-300">Suggestion</span>
                </div>
            </div>
        )}
        
        {/* Loading Visual - Enhanced Prominence & Glow */}
        {isGeneratingVisual && (
             <div className="absolute top-24 right-6 p-5 bg-black/80 backdrop-blur-xl rounded-2xl border border-emerald-500 shadow-[0_0_50px_rgba(16,185,129,0.4)] flex items-center gap-4 z-30 animate-pulse">
                 <div className="relative">
                     <div className="absolute inset-0 bg-emerald-400 blur-lg rounded-full opacity-50 animate-pulse"></div>
                     <Wand2 className="w-8 h-8 text-emerald-300 animate-spin relative z-10" />
                 </div>
                 <div>
                    <span className="block text-base font-bold text-white">Visualizing</span>
                    <span className="text-xs font-medium text-emerald-300 uppercase tracking-wider">Generating Room Idea...</span>
                 </div>
             </div>
        )}

        {/* Status Pill */}
        <div className="absolute top-6 left-6 z-30">
          <div className={`px-4 py-2 rounded-full flex items-center gap-2 text-xs font-bold uppercase tracking-wider backdrop-blur-md transition-all shadow-lg border border-white/10 ${
             status === 'connected' ? 'bg-black/50 text-white' : 'bg-stone-900/80 text-stone-400'
          }`}>
            <div className={`w-2.5 h-2.5 rounded-full ${status === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}></div>
            {status === 'connected' ? 'AI Active' : status}
          </div>
        </div>

        {/* AR Highlights Overlay - Rendered LAST in the container with high Z-index */}
        <div className="absolute inset-0 pointer-events-none z-40">
           {highlights.map((box, i) => (
             <div 
               key={i}
               className="absolute border-[3px] border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.8)] bg-emerald-500/10 rounded-xl animate-pulse flex items-start justify-center backdrop-blur-[1px] transition-all duration-300 ease-out"
               style={{
                 top: `${box.ymin}%`,
                 left: `${box.xmin}%`,
                 height: `${box.ymax - box.ymin}%`,
                 width: `${box.xmax - box.xmin}%`
               }}
             >
                <span className="absolute -top-7 left-0 bg-emerald-500 text-black text-[11px] font-bold px-2 py-1 rounded shadow-lg uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap">
                  <Scan className="w-3 h-3" />
                  {box.label}
                </span>

                {/* Tech Corners */}
                <div className="absolute top-0 left-0 w-2.5 h-2.5 border-t-[3px] border-l-[3px] border-white/80 rounded-tl shadow-sm"></div>
                <div className="absolute top-0 right-0 w-2.5 h-2.5 border-t-[3px] border-r-[3px] border-white/80 rounded-tr shadow-sm"></div>
                <div className="absolute bottom-0 left-0 w-2.5 h-2.5 border-b-[3px] border-l-[3px] border-white/80 rounded-bl shadow-sm"></div>
                <div className="absolute bottom-0 right-0 w-2.5 h-2.5 border-b-[3px] border-r-[3px] border-white/80 rounded-br shadow-sm"></div>
             </div>
           ))}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-black/80 backdrop-blur-xl border-t border-white/10 p-6 flex items-center justify-between shrink-0 pb-8 md:pb-6 z-40">
        <button 
             onClick={onClose}
             className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white"
        >
             <X className="w-6 h-6" />
        </button>

        {/* Audio Waveform/Active Indicator */}
        <div className={`flex items-center gap-1 h-8 ${status === 'connected' ? 'opacity-100' : 'opacity-30'}`}>
             <div className="w-1.5 bg-emerald-500 rounded-full animate-bounce h-full" style={{ animationDuration: '1s' }}></div>
             <div className="w-1.5 bg-emerald-400 rounded-full animate-bounce h-2/3" style={{ animationDuration: '0.8s' }}></div>
             <div className="w-1.5 bg-emerald-500 rounded-full animate-bounce h-full" style={{ animationDuration: '1.2s' }}></div>
             <div className="w-1.5 bg-emerald-400 rounded-full animate-bounce h-3/4" style={{ animationDuration: '0.9s' }}></div>
             <div className="w-1.5 bg-emerald-500 rounded-full animate-bounce h-1/2" style={{ animationDuration: '1.1s' }}></div>
        </div>

        <button 
             onClick={() => setIsMuted(!isMuted)}
             className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg relative ${
               isMuted 
                ? 'bg-red-500/20 text-red-500 border border-red-500/50' 
                : isUserSpeaking 
                    ? 'bg-emerald-500 text-white scale-110 shadow-emerald-500/50' 
                    : 'bg-white text-black hover:scale-105'
             }`}
           >
             {!isMuted && isUserSpeaking && (
                <span className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-30"></span>
             )}
             {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className={`w-6 h-6 ${isUserSpeaking ? 'animate-pulse' : ''}`} />}
        </button>
      </div>

      <style>{`
        @keyframes scan {
          0% { background-position: 0% 0%; }
          100% { background-position: 0% 200%; }
        }
        .animate-scan {
           animation: scan 4s linear infinite;
        }
      `}</style>
    </div>
  );
};

export default LiveSession;