import React from 'react';
import { UploadedImage } from '../types';
import MarkdownRenderer from './MarkdownRenderer';
import { RotateCcw } from 'lucide-react';

interface AnalysisResultProps {
  image: UploadedImage;
  analysisText: string;
  onReset: () => void;
}

const AnalysisResult: React.FC<AnalysisResultProps> = ({ image, analysisText, onReset }) => {
  return (
    <div className="w-full max-w-6xl mx-auto animate-fade-in">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
        {/* Left Column: Image */}
        <div className="flex flex-col gap-4">
          <div className="relative rounded-3xl overflow-hidden shadow-lg border border-stone-200 bg-stone-100 aspect-video lg:aspect-auto lg:h-[600px]">
            <img 
              src={image.previewUrl} 
              alt="Uploaded Room" 
              className="w-full h-full object-cover"
            />
            <div className="absolute top-4 right-4">
                <button 
                  onClick={onReset}
                  className="bg-white/90 backdrop-blur text-stone-700 hover:text-emerald-600 px-4 py-2 rounded-full text-sm font-semibold shadow-sm transition-all flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  Analyze Another
                </button>
            </div>
          </div>
          <div className="bg-emerald-50 rounded-xl p-4 border border-emerald-100">
            <p className="text-sm text-emerald-800 font-medium text-center">
              💡 Tip: Ask the Chatbot specifically about items you see in this photo!
            </p>
          </div>
        </div>

        {/* Right Column: Text Analysis */}
        <div className="bg-white rounded-3xl p-8 shadow-sm border border-stone-200 h-fit lg:min-h-[600px]">
          <div className="flex items-center gap-3 mb-6 border-b border-stone-100 pb-4">
            <div className="w-2 h-8 bg-emerald-500 rounded-full"></div>
            <h2 className="text-2xl font-bold text-stone-800">Declutter Plan</h2>
          </div>
          <MarkdownRenderer content={analysisText} />
        </div>
      </div>
    </div>
  );
};

export default AnalysisResult;