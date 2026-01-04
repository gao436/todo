
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const parseSmartTask = async (input: string) => {
  const model = "gemini-3-flash-preview";
  const now = new Date();
  const localDateContext = now.toISOString().split('T')[0];
  const localDayOfWeek = now.getDay();

  const response = await ai.models.generateContent({
    model: model,
    contents: `你是一个中文语义解析专家。请将用户输入的待办事项描述解析为结构化数据。
    
    当前上下文：
    - 今天日期：${localDateContext}
    - 今天星期：${['日','一','二','三','四','五','六'][localDayOfWeek]}
    
    输入： "${input}"
    
    输出要求：
    - title: 任务名称
    - date: YYYY-MM-DD 格式
    - time: HH:mm 格式
    - recurrenceType: 'none', 'daily', 'weekly', 'monthly' 之一
    - daysOfWeek: 周几数字数组`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          date: { type: Type.STRING },
          time: { type: Type.STRING },
          recurrenceType: { type: Type.STRING },
          daysOfWeek: { type: Type.ARRAY, items: { type: Type.INTEGER } }
        },
        required: ["title", "date"]
      }
    }
  });

  return JSON.parse(response.text);
};

export const generateReview = async (period: string, tasks: any[]) => {
  const model = "gemini-3-flash-preview";
  
  const taskSummary = tasks.map(t => `- [${t.status}] ${t.title} (${t.category})`).join('\n');

  const response = await ai.models.generateContent({
    model: model,
    contents: `你是一个高效能教练和总结专家。请针对以下用户在${period}内的任务表现进行深度复盘总结。
    
    任务列表：
    ${taskSummary}
    
    要求：
    1. 总结已完成的成就。
    2. 分析未完成或延期的原因。
    3. 给出具有洞察力的建议以提高下个周期的效率。
    4. 语言要专业且富有鼓励性。
    5. 使用 Markdown 格式输出。`,
  });

  return response.text;
};
