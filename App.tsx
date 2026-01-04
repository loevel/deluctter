import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import ImageUploader from './components/ImageUploader';
import AnalysisResult from './components/AnalysisResult';
import ChatWidget from './components/ChatWidget';
import LiveSession from './components/LiveSession';
import { UploadedImage, AppState } from './types';
import { analyzeRoomImage } from './services/geminiService';
import { Sparkles, LayoutGrid, CheckCircle2, Video } from 'lucide-react';

const App: React.FC = () => {
  // Initialize state from localStorage if available
  const [appState, setAppState] = useState<AppState>(() => {
    const saved = localStorage.getItem('declutter_appState');
    return (saved as AppState) || AppState.IDLE;
  });

  const [currentImage, setCurrentImage] = useState<UploadedImage | null>(() => {
    const saved = localStorage.getItem('declutter_image');
    try {
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      console.error("Failed to parse saved image", e);
      return null;
    }
  });

  const [analysisText, setAnalysisText] = useState<string>(() => {
    return localStorage.getItem('declutter_analysis') || '';
  });

  const [chatResetKey, setChatResetKey] = useState(0);

  // Persistence Effects
  useEffect(() => {
    localStorage.setItem('declutter_appState', appState);
  }, [appState]);

  useEffect(() => {
    if (currentImage) {
      try {
        localStorage.setItem('declutter_image', JSON.stringify(currentImage));
      } catch (e) {
        console.warn("Image too large to save to localStorage", e);
      }
    } else {
      localStorage.removeItem('declutter_image');
    }
  }, [currentImage]);

  useEffect(() => {
    localStorage.setItem('declutter_analysis', analysisText);
  }, [analysisText]);

  const handleImageSelected = async (image: UploadedImage) => {
    setCurrentImage(image);
    setAppState(AppState.ANALYZING);
    try {
      const result = await analyzeRoomImage(image);
      setAnalysisText(result);
      setAppState(AppState.RESULT);
    } catch (error) {
      console.error(error);
      setAppState(AppState.ERROR);
      // Optional: Add basic error handling UI here
    }
  };

  const handleReset = () => {
    setAppState(AppState.IDLE);
    setCurrentImage(null);
    setAnalysisText('');
    
    // Clear persistence
    localStorage.removeItem('declutter_appState');
    localStorage.removeItem('declutter_image');
    localStorage.removeItem('declutter_analysis');
    localStorage.removeItem('declutter_chat_history');
    
    // Force ChatWidget to remount and reset
    setChatResetKey(prev => prev + 1);
  };

  // If in Live mode, render the full screen session
  if (appState === AppState.LIVE) {
    return <LiveSession onClose={() => setAppState(AppState.IDLE)} />;
  }

  return (
    <div className="min-h-screen bg-stone-50 flex flex-col font-sans selection:bg-emerald-200">
      <Header />
      
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12">
        {appState === AppState.IDLE || appState === AppState.ANALYZING ? (
          <div className="flex flex-col items-center justify-center min-h-[70vh] gap-12">
            
            {/* Hero Section */}
            <div className="text-center max-w-2xl space-y-6">
               <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-stone-200 shadow-sm text-sm text-stone-600 mb-4">
                  <span className="flex h-2 w-2 rounded-full bg-emerald-500"></span>
                  <span>Now using Gemini 3 Pro</span>
               </div>
              <h1 className="text-4xl md:text-6xl font-bold text-stone-900 leading-tight">
                Organize your space with <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-teal-500">AI clarity</span>
              </h1>
              <p className="text-lg md:text-xl text-stone-500 leading-relaxed">
                Upload a photo of your messy room or use Live Mode to get real-time advice.
              </p>
              
              {/* Primary Call to Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-4">
                 <button 
                   onClick={() => setAppState(AppState.LIVE)}
                   className="group relative inline-flex items-center gap-3 px-8 py-4 bg-stone-900 text-white rounded-full font-semibold shadow-lg hover:bg-stone-800 transition-all hover:scale-105 active:scale-95"
                 >
                    <div className="absolute inset-0 rounded-full border border-white/20"></div>
                    <Video className="w-5 h-5 text-emerald-400 group-hover:animate-pulse" />
                    <span>Start Live Session</span>
                 </button>
                 <span className="text-stone-400 text-sm font-medium">or upload below</span>
              </div>
            </div>

            {/* Uploader */}
            <div className="w-full">
               <ImageUploader 
                 onImageSelected={handleImageSelected} 
                 isAnalyzing={appState === AppState.ANALYZING} 
               />
            </div>

            {/* Feature Pills */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-3xl">
               <div className="flex flex-col items-center text-center p-4">
                  <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
                     <Sparkles className="w-6 h-6" />
                  </div>
                  <h3 className="font-semibold text-stone-800">Instant Analysis</h3>
                  <p className="text-sm text-stone-500 mt-1">Get immediate feedback on what to keep and what to toss.</p>
               </div>
               <div className="flex flex-col items-center text-center p-4">
                  <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-3">
                     <LayoutGrid className="w-6 h-6" />
                  </div>
                  <h3 className="font-semibold text-stone-800">Smart Layouts</h3>
                  <p className="text-sm text-stone-500 mt-1">Discover optimal storage solutions for your specific layout.</p>
               </div>
               <div className="flex flex-col items-center text-center p-4">
                  <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-600 flex items-center justify-center mb-3">
                     <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="font-semibold text-stone-800">Action Plans</h3>
                  <p className="text-sm text-stone-500 mt-1">Step-by-step guides to tackle the clutter effectively.</p>
               </div>
            </div>

          </div>
        ) : (
          <AnalysisResult 
            image={currentImage!} 
            analysisText={analysisText} 
            onReset={handleReset} 
          />
        )}
      </main>

      {/* Chat Bot Widget (Only show when not in Live Mode) */}
      <ChatWidget key={chatResetKey} currentImage={currentImage} />
    </div>
  );
};

export default App;