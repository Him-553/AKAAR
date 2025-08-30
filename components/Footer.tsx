import React from 'react';
import Icon from './Icon';

const Footer: React.FC = () => {
  return (
    <footer className="text-center mt-12 mb-4 animate-fade-in-up" style={{ animationDelay: '0.5s' }}>
      <div className="flex justify-center items-center gap-4">
        <p className="text-sm font-bold text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-500 tracking-wide">
          Developed by Himanshu
        </p>
        <a 
          href="https://www.instagram.com/_himanshurainaa/" 
          target="_blank" 
          rel="noopener noreferrer"
          className="text-slate-400 hover:text-white transition-transform duration-300 transform hover:scale-110"
          aria-label="Himanshu's Instagram profile"
        >
          <Icon icon="instagram" className="w-6 h-6" />
        </a>
      </div>
    </footer>
  );
};

export default Footer;