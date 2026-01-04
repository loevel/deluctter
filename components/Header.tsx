import React from 'react';
import { Sparkles } from 'lucide-react';

const Header: React.FC = () => {
  return (
    <header className="w-full py-6 px-4 md:px-8 flex items-center justify-between border-b border-stone-200 bg-white sticky top-0 z-10">
      <div className="flex items-center gap-2">
        <div className="bg-emerald-100 p-2 rounded-lg">
          <Sparkles className="w-6 h-6 text-emerald-600" />
        </div>
        <h1 className="text-xl font-bold text-stone-800 tracking-tight">DeclutterAI</h1>
      </div>
      <nav className="hidden md:flex gap-6 text-sm font-medium text-stone-600">
        <a href="#" className="hover:text-emerald-600 transition-colors">How it Works</a>
        <a href="#" className="hover:text-emerald-600 transition-colors">Examples</a>
        <a href="#" className="hover:text-emerald-600 transition-colors">About</a>
      </nav>
    </header>
  );
};

export default Header;