/**
 * Chat Service
 * Orchestrates AI communication and MCP Client
 */
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { getTransports } = require('../mcp/mcp-transport');
const { startMcpServer } = require('../mcp/mcp-server');

class ChatService {
  constructor() {
    this.mcpClientReady = false;
    
    // Initialize Gemini API
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("[ChatService] GEMINI_API_KEY is not defined in .env file.");
    } else {
      this.genAI = new GoogleGenerativeAI(apiKey);
      this.model = this.genAI.getGenerativeModel({
        model: "gemini-3.5-flash",
        systemInstruction: "You are an AI ERP Assistant for Laser ERP. You are currently talking to an Admin user. You have access to MCP tools to fetch live ERP data. Always use the provided tools if the user asks for real-time information (like pending job cards, dashboard summary, etc.). Once you receive the data from a tool, you MUST formulate a conversational text response summarizing the data for the user. Never return an empty response."
      });
    }
  }

  async ensureMcpClient() {
    if (this.mcpClientReady) return;
    
    await startMcpServer();
    
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { clientTransport } = await getTransports();
    
    this.mcpClient = new Client({ name: "erp-chat-client", version: "1.0.0" }, { capabilities: {} });
    await this.mcpClient.connect(clientTransport);
    this.mcpClientReady = true;
    console.log("[ChatService] MCP Client connected");
  }

  async processMessage(message, userContext, history = [], language = 'auto') {
    try {
      if (!this.model) {
        return "Error: AI API key is missing or invalid on the server.";
      }

      await this.ensureMcpClient();

      const mcpToolsList = await this.mcpClient.listTools();
      const geminiTools = mcpToolsList.tools.map(tool => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema
      }));

      const chat = this.model.startChat({
        history: history || [],
        tools: geminiTools.length > 0 ? [{ functionDeclarations: geminiTools }] : undefined
      });

      // Inject language strict rules dynamically
      const langNames = {
        'auto': 'Auto-detect user language',
        'en': 'English',
        'mr': 'Marathi (मराठी)',
        'hi': 'Hindi (हिन्दी)',
        'gu': 'Gujarati (ગુજરાતી)',
        'kn': 'Kannada (ಕನ್ನಡ)'
      };
      const targetLang = langNames[language] || 'Auto-detect';

      const enhancedMessage = `
The Admin User (${userContext.username}) asks: "${message}"

---
[SYSTEM INSTRUCTION FOR THIS REQUEST]:
- Target Response Language: ${targetLang}. (If Auto-detect, match the language of my query).
- CRITICAL DATABASE RULE: NEVER translate database search parameters, city names, or technical terms when calling MCP tools. For example, if I ask "पुणे मधले customers" or "Pending job cards किती आहेत", you MUST pass the English value "Pune" or "Pending" to the tool. NEVER pass translated Marathi/Hindi strings to MCP tools.
- Preserve all exact IDs (e.g., JC-2026-000032), Statuses (Pending, Cutting, Bending, Completed), Machine Codes, and numbers.
- Do not translate MCP tool names.
- Keep the response natural and conversational in the target language.
`;

      console.log(`[ChatService] Sending message to Gemini (Language: ${targetLang})...`);
      let result = await chat.sendMessage(enhancedMessage);
      let response = result.response;

      // Extract function calls properly
      const calls = typeof response.functionCalls === 'function' ? response.functionCalls() : response.functionCalls;
      let functionResponses = [];

      if (calls && calls.length > 0) {
        for (const call of calls) {
          const roleCode = String(userContext.role_code || '').trim().toUpperCase();
          const roleName = String(userContext.role || '').trim().toLowerCase();
          
          if (roleCode !== 'ADMIN' && roleName !== 'admin') {
             throw new Error("Unauthorized: Only Admins can execute ERP tools.");
          }

          console.log(`[ChatService] Executing MCP Tool: ${call.name}`);
          
          const mcpResult = await this.mcpClient.callTool({
            name: call.name,
            arguments: call.args || {}
          });

          const textContent = mcpResult.content.find(c => c.type === 'text')?.text || "{}";
          
          // Parse the JSON string into an actual object for the Gemini API
          let parsedResponse;
          try {
            parsedResponse = JSON.parse(textContent);
          } catch (e) {
            parsedResponse = { data: textContent };
          }
          
          functionResponses.push({
            functionResponse: {
              name: call.name,
              response: parsedResponse // Must be a JSON object, not a string
            }
          });
        }
        
        // Send the tool results back for the final answer
        result = await chat.sendMessage(functionResponses);
        response = result.response;
      }

      const text = typeof response.text === 'function' ? response.text() : response.text;
      
      // If the AI somehow still returns an empty string after receiving data, fallback to raw data
      if (!text || text.trim() === '') {
         if (calls && calls.length > 0) {
            return "I fetched the data, but formatting failed. Here is the raw data:\n\n" + JSON.stringify(functionResponses[0].functionResponse.response, null, 2);
         }
      }

      return text || "I have completed the task but generated no text response.";
    } catch (error) {
      console.error("[ChatService] AI generation error:", error);
      
      const errorStr = String(error.message || error);
      if (errorStr.includes("429") || errorStr.toLowerCase().includes("quota")) {
        return "⏳ **Free Tier Limit Reached:** We are asking questions a little too fast! Please wait exactly **60 seconds** for the free API limit to reset, and then ask your question again.";
      }
      
      const msg = error.message ? error.message.split('\n')[0] : "Unknown AI API error";
      return `Sorry, I encountered an error communicating with the AI: ${msg}`;
    }
  }
}

module.exports = new ChatService();
