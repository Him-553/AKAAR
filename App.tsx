import React, { useState, useRef } from 'react';
import type { UploadedImage } from './types';
import Header from './components/Header';
import ImageUploader from './components/ImageUploader';
import ResultDisplay from './components/ResultDisplay';
import { generateVirtualTryOnImage, getStyleSuggestions } from './services/geminiService';
import Icon from './components/Icon';
import CustomChangesBox from './components/CustomChangesBox';
import Footer from './components/Footer';

// Helper to convert a data URL (base64) string back into an UploadedImage object
const dataUrlToUploadedImage = async (dataUrl: string, fileName = "generated-image.png"): Promise<UploadedImage> => {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const file = new File([blob], fileName, { type: blob.type });

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const result = reader.result as string;
            const base64 = result.split(',')[1];
            resolve({
                file,
                previewUrl: result,
                base64,
                mimeType: file.type,
            });
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
};


const App: React.FC = () => {
  // Original uploaded images
  const [personImage, setPersonImage] = useState<UploadedImage | null>(null);
  const [outfits, setOutfits] = useState<UploadedImage[]>([]);
  
  // The current base image for the NEXT generation. Starts as the user's photo, gets updated with each result.
  const [baseImageForGeneration, setBaseImageForGeneration] = useState<UploadedImage | null>(null);

  const [customPrompt, setCustomPrompt] = useState<string>('');
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isGeneratingSuggestions, setIsGeneratingSuggestions] = useState<boolean>(false);

  const updateFileInputRef = useRef<HTMLInputElement>(null);
  const [outfitToUpdate, setOutfitToUpdate] = useState<number | null>(null);

  const canTryOn = baseImageForGeneration && (outfits.length > 0 || customPrompt.trim() !== '') && !isLoading;

  const getButtonText = () => {
    if (isLoading) return 'Generating...';
    if (!personImage) return 'Upload Your Photo to Start';
    if (outfits.length === 0 && customPrompt.trim() === '' && !generatedImage) return 'Add Outfit or Custom Change';
    if (generatedImage) return "Generate Again";
    return 'Try It On!';
  };

  const handleStartOver = () => {
    setGeneratedImage(null);
    setError(null);
    setSuggestions([]);
    setCustomPrompt('');
    setBaseImageForGeneration(personImage);
  }

  const handleSetPersonImage = (images: UploadedImage[] | null) => {
    const newPersonImage = images ? images[0] : null;
    setPersonImage(newPersonImage);
    setBaseImageForGeneration(newPersonImage); // Set the base for the first generation
    setGeneratedImage(null); // Reset everything if a new photo is uploaded
    setError(null);
    setSuggestions([]);
    setCustomPrompt('');
  }
  
  const handleOutfitsChange = () => {
      // If a result is already shown, starting over makes the most sense
      if(generatedImage) {
          handleStartOver();
      } else {
         setGeneratedImage(null);
         setError(null);
         setSuggestions([]);
      }
  }

  const handleAddOutfits = (newOutfits: UploadedImage[] | null) => {
    if (newOutfits && newOutfits.length > 0) {
      setOutfits(prev => [...prev, ...newOutfits].slice(0, 5));
      handleOutfitsChange();
    }
  };

  const handleRemoveOutfit = (indexToRemove: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setOutfits(prev => prev.filter((_, index) => index !== indexToRemove));
    handleOutfitsChange();
  };

  const handleEditClick = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setOutfitToUpdate(index);
    updateFileInputRef.current?.click();
  };

  const handleUpdateFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && outfitToUpdate !== null) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        const updatedOutfit: UploadedImage = { file, previewUrl: result, base64, mimeType: file.type };
        setOutfits(prev => {
          const newOutfits = [...prev];
          newOutfits[outfitToUpdate] = updatedOutfit;
          return newOutfits;
        });
        setOutfitToUpdate(null);
        handleOutfitsChange();
      };
      reader.readAsDataURL(file);
    }
    if (e.target) e.target.value = '';
  };

  const handleTryOn = async () => {
    if (!canTryOn || !baseImageForGeneration) return;

    setIsLoading(true);
    setError(null);
    // Do not clear the old generatedImage, so it stays visible while loading
    setSuggestions([]);
    setIsGeneratingSuggestions(false);
    
    // On the first run, pass the outfits. On subsequent (refinement) runs, don't pass them again.
    const outfitsForThisGeneration = generatedImage ? [] : outfits;

    try {
      const imageUrl = await generateVirtualTryOnImage(baseImageForGeneration, outfitsForThisGeneration, customPrompt, (message) => setLoadingMessage(message));
      setGeneratedImage(imageUrl);
      
      // Update the base image for the *next* generation
      const newBaseImage = await dataUrlToUploadedImage(imageUrl);
      setBaseImageForGeneration(newBaseImage);

      // Only generate style suggestions on the first run with outfits
      if (outfits.length > 0 && !generatedImage) {
        setIsGeneratingSuggestions(true);
        const newSuggestions = await getStyleSuggestions(baseImageForGeneration, outfits);
        setSuggestions(newSuggestions);
      }
    } catch (e) {
      if (e instanceof Error) setError(e.message);
      else setError("An unexpected error occurred.");
    } finally {
      setIsLoading(false);
      setIsGeneratingSuggestions(false);
      setLoadingMessage('');
    }
  };

  const handleDownload = () => {
    if (!generatedImage) return;
    const extension = generatedImage.substring(generatedImage.indexOf('/') + 1, generatedImage.indexOf(';'));
    const link = document.createElement('a');
    link.href = generatedImage;
    link.download = `ΛkaaR-try-on.${extension || 'png'}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <main className="min-h-screen p-4 sm:p-6 md:p-8">
      <div className="max-w-screen-xl mx-auto">
        <Header />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10 items-start animate-fade-in-up">
          
          {/* Left Column */}
          <div className="flex flex-col gap-6">
            <div className="bg-slate-900 p-4 md:p-6 rounded-2xl border border-slate-800">
              <ImageUploader
                title="1. Your Photo"
                icon="person"
                onImageUpload={handleSetPersonImage}
                imagePreviewUrl={personImage?.previewUrl || null}
              />
            </div>

            <div className="bg-slate-900 p-4 md:p-6 rounded-2xl border border-slate-800">
               <h3 className="text-sm font-semibold text-slate-200 mb-2 flex items-center">
                <Icon icon="outfit" className="w-5 h-5 mr-2 text-indigo-400" />
                2. The Outfit(s)
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {outfits.map((outfit, index) => (
                  <div key={index} className="relative group aspect-square rounded-lg overflow-hidden border-2 border-transparent hover:border-indigo-500 transition-colors">
                    <img src={outfit.previewUrl} alt={`Outfit ${index + 1}`} className="object-cover w-full h-full" />
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                       <button onClick={(e) => handleEditClick(index, e)} className="p-2 rounded-full bg-slate-700/80 hover:bg-indigo-600 text-white transition-transform transform active:scale-90" title="Change Outfit">
                        <Icon icon="edit" className="w-4 h-4" />
                       </button>
                       <button onClick={(e) => handleRemoveOutfit(index, e)} className="p-2 rounded-full bg-slate-700/80 hover:bg-red-500 text-white transition-transform transform active:scale-90" title="Remove Outfit">
                        <Icon icon="close" className="w-4 h-4" />
                       </button>
                    </div>
                  </div>
                ))}
                {outfits.length < 5 && (
                 <ImageUploader title="" icon="outfit" onImageUpload={handleAddOutfits} imagePreviewUrl={null} allowMultiple={true} />
                )}
              </div>
            </div>

            {!generatedImage && (
              <>
                <CustomChangesBox
                  title="3. Add Custom Changes (Optional)"
                  customPrompt={customPrompt} onPromptChange={setCustomPrompt} suggestions={suggestions} isGeneratingSuggestions={isGeneratingSuggestions}
                  onSuggestionClick={(suggestion) => setCustomPrompt(prev => `${prev} ${suggestion}`.trim())}
                />
                 <button onClick={handleTryOn} disabled={!canTryOn} className="w-full py-3 px-5 md:py-4 md:px-6 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold rounded-xl text-base md:text-lg hover:from-indigo-500 hover:to-purple-500 disabled:from-slate-700 disabled:to-slate-600 disabled:text-slate-400 disabled:cursor-not-allowed transition-all duration-300 transform hover:scale-105 active:scale-95">
                    {getButtonText()}
                </button>
              </>
            )}
          </div>

          {/* Right Column */}
          <div className="lg:sticky lg:top-8 flex flex-col gap-6">
            <ResultDisplay
              isLoading={isLoading} error={error} generatedImage={generatedImage} onDownload={handleDownload} loadingMessage={loadingMessage}
            />
            {generatedImage && (
              <>
                <CustomChangesBox
                  title="Refine with Custom Changes"
                  customPrompt={customPrompt} onPromptChange={setCustomPrompt} suggestions={suggestions} isGeneratingSuggestions={isGeneratingSuggestions}
                  onSuggestionClick={(suggestion) => setCustomPrompt(suggestion)} // Clicking a suggestion replaces the prompt for refinement
                />
                <div className="flex items-center gap-4">
                    <button onClick={handleStartOver} className="flex items-center justify-center gap-2 w-auto py-3 px-5 border-2 border-slate-600 text-slate-300 font-bold rounded-xl text-base hover:bg-slate-800 hover:border-slate-500 transition-all duration-300 active:scale-95" title="Start Over">
                        <Icon icon="reset" className="w-5 h-5"/>
                        <span>Start Over</span>
                    </button>
                    <button onClick={handleTryOn} disabled={!canTryOn} className="w-full py-3 px-5 md:py-4 md:px-6 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold rounded-xl text-base md:text-lg hover:from-indigo-500 hover:to-purple-500 disabled:from-slate-700 disabled:to-slate-600 disabled:text-slate-400 disabled:cursor-not-allowed transition-all duration-300 transform hover:scale-105 active:scale-95">
                        {getButtonText()}
                    </button>
                </div>
              </>
            )}
          </div>
        </div>
        <input
          type="file" ref={updateFileInputRef} onChange={handleUpdateFileChange} accept="image/png, image/jpeg, image/webp" className="hidden"
        />
        <Footer />
      </div>
    </main>
  );
};

export default App;