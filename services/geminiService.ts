import { GoogleGenAI, Modality, Type } from "@google/genai";
import type { UploadedImage } from '../types';

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable is not set.");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });


export const generateVirtualTryOnImage = async (
    personImage: UploadedImage,
    outfitImages: UploadedImage[],
    customPrompt: string,
    onProgress: (message: string) => void
): Promise<string> => {
    try {
        const hasOutfits = outfitImages.length > 0;
        onProgress(hasOutfits ? "Fitting your new outfit..." : "Applying your custom changes...");

        const finalPrompt = `
// OPERATION: VIRTUAL TRY-ON & PRECISION IMAGE EDITING
// MODE: USER-DIRECTED MODIFICATION.

// --- BASE IMAGE ---
// The first image provided (IMAGE_0) is the base image of the person.

// --- OUTFIT IMAGES (if provided) ---
// Any subsequent images (IMAGE_1, IMAGE_2, etc.) contain clothing items.
// IF OUTFIT IMAGES EXIST:
//   1. Your primary task is a VIRTUAL TRY-ON.
//   2. IGNORE THE MODELS in the outfit images. Extract ONLY the garments.
//   3. Identify the clothing area on the person in IMAGE_0.
//   4. Composite the extracted garments onto the person, realistically matching lighting, shadows, and body pose from IMAGE_0.

// --- CUSTOM CHANGES (if provided) ---
// After the virtual try-on (if applicable), analyze and apply the custom text request: "${customPrompt || 'None.'}"
// 1. IF THE REQUEST IS 'None' or empty, your task is complete.
// 2. The request is the highest priority instruction and can modify ANY part of the image, including the person's hair, face, or the background.
// 3. Apply the requested changes with high fidelity. For example, if asked to "change hairstyle", change only the hair. If asked to "add a hat", add a hat that fits the person's head and the scene's lighting.
// 4. INVALID REQUESTS: Do not change the person's fundamental body shape or identity. "Make me slimmer" is invalid. "Make the jacket slimmer" is valid.
// 5. Blend all changes (both from outfits and custom requests) seamlessly.

// --- FINAL INTEGRITY CHECK (CRITICAL) ---
// The final image MUST preserve all parts of the original person and background from IMAGE_0 that were NOT targeted by either the outfit application or a specific custom request. Unintended changes are a failure. For example, the person's face must remain identical unless the custom prompt specifically asked to change it (e.g., "add a smile").

// --- OUTPUT REQUIREMENTS ---
// The output must be a clean, raw image. Do NOT add any logos, watermarks, text, or any other artifacts to the final image. The output should only contain the edited person and scene.
`;


        const personImagePart = { inlineData: { mimeType: personImage.mimeType, data: personImage.base64 } };
        const outfitImageParts = outfitImages.map(outfit => ({
            inlineData: { mimeType: outfit.mimeType, data: outfit.base64 },
        }));
        const promptPart = { text: finalPrompt };
        
        // The order is critical: Person first, then clothes, then instructions at the very end.
        const allParts = [personImagePart, ...outfitImageParts, promptPart];

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image-preview',
            contents: { parts: allParts },
            config: {
                responseModalities: [Modality.IMAGE, Modality.TEXT],
                // Use zero temperature for maximum precision and to prevent the model from getting "creative" and generating a new person.
                temperature: 0,
            },
        });

        const candidate = response.candidates?.[0];

        if (!candidate) {
            throw new Error("The model did not return a response. This might be due to a network issue or an invalid request.");
        }

        if (candidate.finishReason === 'SAFETY') {
            throw new Error("The generated image was blocked by safety filters. Please try using a different photo, outfit, or custom prompt.");
        }
        
        const imagePart = candidate.content.parts.find(part => part.inlineData);
        
        if (imagePart?.inlineData) {
            const base64ImageBytes = imagePart.inlineData.data;
            const imageUrl = `data:${imagePart.inlineData.mimeType};base64,${base64ImageBytes}`;
            return imageUrl;
        }
        
        throw new Error("The API did not return an image. The response may have been empty, malformed, or blocked by content policies.");

    } catch (error) {
        console.error("Error generating virtual try-on image:", error);
        if (error instanceof Error) {
            throw new Error(`Failed to generate image: ${error.message}`);
        }
        throw new Error("An unknown error occurred during image generation.");
    }
};

export const getStyleSuggestions = async (
    personImage: UploadedImage,
    outfitImages: UploadedImage[]
): Promise<string[]> => {
    try {
        const prompt = `You are an expert fashion stylist AI. Analyze the person in the first image and the outfit they are trying on in the subsequent images. Based on their combined style, suggest 3-5 simple accessories or additions that would complement the look. Return your response as a JSON object with a single key "suggestions" which is an array of short, actionable strings. For example: {"suggestions": ["add a silver watch", "wear a black beanie", "try on some sunglasses"]}. Do not include any other text or explanation.`;
        
        const personImagePart = {
            inlineData: {
                mimeType: personImage.mimeType,
                data: personImage.base64,
            },
        };

        const outfitImageParts = outfitImages.map(outfit => ({
            inlineData: {
                mimeType: outfit.mimeType,
                data: outfit.base64,
            },
        }));
        
        const textPart = { text: prompt };

        const allParts = [personImagePart, ...outfitImageParts, textPart];

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: allParts },
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        suggestions: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING }
                        }
                    }
                }
            }
        });
        
        const jsonText = response.text.trim();
        const result = JSON.parse(jsonText);

        if (result && Array.isArray(result.suggestions)) {
            return result.suggestions;
        }

        return [];

    } catch (error) {
        console.error("Error generating style suggestions:", error);
        // Don't throw an error, just return empty suggestions
        return [];
    }
};