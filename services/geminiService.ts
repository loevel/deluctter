import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { ChatMessage, UploadedImage } from "../types";

// Ensure API key is present
const apiKey = process.env.API_KEY;
if (!apiKey) {
  console.error("API_KEY is missing from environment variables.");
}

export const ai = new GoogleGenAI({ apiKey: apiKey || '' });

const MODEL_NAME = 'gemini-3-pro-preview';
const VISION_MODEL_NAME = 'gemini-2.5-flash-image'; // Nano Banana model for image generation

export const analyzeRoomImage = async (image: UploadedImage): Promise<string> => {
  try {
    const prompt = `
      You are a world-class professional home organizer and interior designer (like Marie Kondo meets The Home Edit).
      
      Analyze the provided image of a room.
      1. Identify the room type and primary function.
      2. List 3-5 specific areas of clutter or disorganization visible.
      3. Provide a step-by-step, actionable decluttering plan for this specific space.
      4. Suggest storage solutions or organizational habits that would improve this room specifically.
      
      Tone: Encouraging, non-judgmental, practical, and motivating.
      Format: Use Markdown with bold headers, bullet points, and clear sections.
    `;

    const response: GenerateContentResponse = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: {
        parts: [
          {
            inlineData: {
              data: image.base64,
              mimeType: image.mimeType
            }
          },
          { text: prompt }
        ]
      }
    });

    return response.text || "I couldn't generate an analysis. Please try again.";
  } catch (error) {
    console.error("Error analyzing image:", error);
    throw error;
  }
};

/**
 * Generates a modified version of the room based on a description.
 * Used by the Live API tool to "show" the user a suggestion.
 * Uses 'gemini-2.5-flash-image' (Nano Banana) for generation.
 */
export const generateVisualSuggestion = async (base64Image: string, promptDescription: string): Promise<string> => {
    try {
        const response = await ai.models.generateContent({
            model: VISION_MODEL_NAME,
            contents: {
                parts: [
                    {
                        inlineData: {
                            data: base64Image,
                            mimeType: 'image/jpeg' // Live API frames are usually JPEGs
                        }
                    },
                    {
                        text: `You are an interior design visualizer. Create a photorealistic visualization of this room with the following changes: ${promptDescription}. Maintain the original angle and lighting as much as possible.`
                    }
                ]
            }
        });

        // Loop to find image part
        if (response.candidates?.[0]?.content?.parts) {
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData && part.inlineData.data) {
                    return `data:image/png;base64,${part.inlineData.data}`;
                }
            }
        }
        throw new Error("No image generated");
    } catch (e) {
        console.error("Visual suggestion failed", e);
        throw e;
    }
};

export const sendChatMessage = async (
  history: ChatMessage[], 
  newMessage: string, 
  currentImage?: UploadedImage | null
): Promise<string> => {
  try {
    const parts: any[] = [];
    
    let promptContext = "You are a helpful home organization assistant named DeclutterBot.";
    
    if (currentImage) {
        promptContext += " The user has uploaded an image of their room. Use this image context to answer questions if they refer to 'this room' or 'the image'.";
        parts.push({
            inlineData: {
                data: currentImage.base64,
                mimeType: currentImage.mimeType
            }
        });
    }

    const historyText = history.map(h => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`).join('\n');
    
    const finalPrompt = `
      ${promptContext}
      
      Conversation History:
      ${historyText}
      
      User: ${newMessage}
      Assistant:
    `;
    
    const requestParts: any[] = [{ text: finalPrompt }];
    if (currentImage) {
      requestParts.unshift({
        inlineData: {
            data: currentImage.base64,
            mimeType: currentImage.mimeType
        }
      });
    }

    const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
            parts: requestParts
        }
    });

    return response.text || "I'm having trouble thinking of a response.";

  } catch (error) {
    console.error("Error in chat:", error);
    return "Sorry, I encountered an error connecting to the AI.";
  }
};