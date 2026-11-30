"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { useTranslations } from "next-intl";
import { Send, Bot, User, MessageSquare, Smartphone, Globe, Zap, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChannelType } from "@/types";

interface SimulatedMessage {
  id: string;
  conversationId: string;
  channel: ChannelType;
  direction: "inbound" | "outbound";
  content: string;
  createdAt: string;
  isAI: boolean;
}

const CHANNEL_CONFIG: Record<ChannelType, { icon: React.ReactNode; color: string; name: string }> = {
  whatsapp: { icon: <MessageSquare className="h-4 w-4" />, color: "text-green-400", name: "WhatsApp" },
  instagram: { icon: <Smartphone className="h-4 w-4" />, color: "text-pink-400", name: "Instagram" },
  facebook: { icon: <Globe className="h-4 w-4" />, color: "text-blue-400", name: "Facebook" },
};

const DUMMY_CONVERSATIONS = [
  { id: "conv-1", channel: "whatsapp" as ChannelType, contactName: "John Doe", contactPhone: "+15551234567" },
  { id: "conv-2", channel: "instagram" as ChannelType, contactName: "Jane Smith", contactPhone: "@janesmith" },
  { id: "conv-3", channel: "facebook" as ChannelType, contactName: "Bob Wilson", contactPhone: "Bob Wilson" },
];

export default function TestClientPage() {
  const t = useTranslations("TestClient");
  const [selectedConv, setSelectedConv] = useState(DUMMY_CONVERSATIONS[0]);
  const [messages, setMessages] = useState<SimulatedMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);

  // Load dummy messages for selected conversation
  useEffect(() => {
    const dummyMsgs: SimulatedMessage[] = [
      {
        id: "msg-1",
        conversationId: selectedConv.id,
        channel: selectedConv.channel,
        direction: "inbound",
        content: "Hello, I'm interested in your services!",
        createdAt: new Date(Date.now() - 300000).toISOString(),
        isAI: false,
      },
      {
        id: "msg-2",
        conversationId: selectedConv.id,
        channel: selectedConv.channel,
        direction: "outbound",
        content: "Hi! Thanks for reaching out. How can I help you today?",
        createdAt: new Date(Date.now() - 240000).toISOString(),
        isAI: true,
      },
    ];
    setMessages(dummyMsgs);
  }, [selectedConv.id]);

  const sendAsClient = async () => {
    if (!input.trim() || sending) return;

    const userMsg: SimulatedMessage = {
      id: `msg-${Date.now()}`,
      conversationId: selectedConv.id,
      channel: selectedConv.channel,
      direction: "inbound",
      content: input.trim(),
      createdAt: new Date().toISOString(),
      isAI: false,
    };

    setMessages((prev) => [...prev, userMsg]);
    const userInput = input;
    setInput("");
    setSending(true);

    // Simulate network delay
    await new Promise((r) => setTimeout(r, 800));
    setSending(false);

    // Trigger AI auto-reply
    setAiThinking(true);
    await new Promise((r) => setTimeout(r, 1500));

    // Generate AI response based on input
    const aiResponse = generateAIResponse(userInput, selectedConv.channel);
    
    const aiMsg: SimulatedMessage = {
      id: `msg-${Date.now() + 1}`,
      conversationId: selectedConv.id,
      channel: selectedConv.channel,
      direction: "outbound",
      content: aiResponse,
      createdAt: new Date().toISOString(),
      isAI: true,
    };

    setMessages((prev) => [...prev, aiMsg]);
    setAiThinking(false);

    // Simulate lead classification
    if (userInput.toLowerCase().includes("price") || userInput.toLowerCase().includes("buy") || userInput.toLowerCase().includes("cost")) {
      setTimeout(() => {
        const leadMsg: SimulatedMessage = {
          id: `lead-${Date.now()}`,
          conversationId: selectedConv.id,
          channel: selectedConv.channel,
          direction: "outbound",
          content: "🤖 **Lead Detected!** Score: 85 | Intent: Purchase | Action: Send Quote",
          createdAt: new Date().toISOString(),
          isAI: true,
        };
        setMessages((prev) => [...prev, leadMsg]);
      }, 500);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendAsClient();
    }
  };

  const config = CHANNEL_CONFIG[selectedConv.channel];

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col bg-background">
      {/* Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <div className={`flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 ${config.color}`}>
            {config.icon}
          </div>
          <div>
            <h1 className="font-semibold text-foreground">{config.name} Client Simulator</h1>
            <p className="text-xs text-muted-foreground">{selectedConv.contactName} · {selectedConv.contactPhone}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedConv.id}
            onChange={(e) => setSelectedConv(DUMMY_CONVERSATIONS.find((c) => c.id === e.target.value)!)}
            className="border rounded px-2 py-1 text-sm bg-input"
          >
            {DUMMY_CONVERSATIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {CHANNEL_CONFIG[c.channel].name} - {c.contactName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <p>Select a conversation to start testing</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                "flex gap-3 max-w-[80%]",
                msg.direction === "inbound" ? "justify-start" : "justify-end"
              )}
            >
              <div
                className={cn(
                  "flex flex-col gap-1 rounded-2xl px-4 py-2.5 max-w-[70%]",
                  msg.direction === "inbound"
                    ? "rounded-bl-sm bg-muted text-foreground"
                    : msg.isAI
                    ? "rounded-br-sm bg-primary/10 text-foreground border border-primary/20"
                    : "rounded-br-sm bg-primary text-primary-foreground"
                )}
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {msg.isAI && <Bot className="h-3 w-3" />}
                  {msg.direction === "inbound" ? <User className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                  <span>{msg.direction === "inbound" ? "Customer" : msg.isAI ? "AI Agent" : "You (Agent)"}</span>
                  <span className="text-xs opacity-50">{new Date(msg.createdAt).toLocaleTimeString()}</span>
                </div>
                <div className="whitespace-pre-wrap text-sm">{msg.content}</div>
              </div>
            </div>
          ))
        )}

        {aiThinking && (
          <div className="flex justify-start">
            <div className="flex gap-1.5 px-4 py-2 bg-muted rounded-2xl rounded-bl-sm">
              <span className="h-2 w-2 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="h-2 w-2 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="h-2 w-2 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        )}

        <div ref={(el) => el?.scrollIntoView({ behavior: "smooth" })} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-border p-4 bg-card">
        <div className="flex items-end gap-2 max-w-3xl mx-auto">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t("placeholder")}
            rows={1}
            disabled={sending || aiThinking}
            className={cn(
              "flex-1 resize-none rounded-xl border border-input bg-background px-4 py-3 text-sm",
              "focus:outline-none focus:ring-2 focus:ring-ring",
              "disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          />
          <button
            onClick={sendAsClient}
            disabled={!input.trim() || sending || aiThinking}
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground",
              "hover:bg-primary/90 active:scale-[0.95]",
              "disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            )}
            aria-label="Send"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          {t("hint")}
        </p>
      </div>
    </div>
  );
}

function generateAIResponse(input: string, channel: ChannelType): string {
  const lower = input.toLowerCase();
  
  if (lower.includes("hello") || lower.includes("hi") || lower.includes("hey")) {
    return "Hello! 👋 Welcome to our business. How can I assist you today?";
  }
  
  if (lower.includes("price") || lower.includes("cost") || lower.includes("buy") || lower.includes("purchase")) {
    return "Thanks for your interest! Our pricing starts at $29/month for the basic plan. Would you like me to send you a detailed quote or schedule a quick demo?";
  }
  
  if (lower.includes("demo") || lower.includes("trial") || lower.includes("try")) {
    return "Absolutely! I can set up a 14-day free trial for you. What's the best email to send the invite to?";
  }
  
  if (lower.includes("support") || lower.includes("help") || lower.includes("issue") || lower.includes("problem")) {
    return "I'm sorry to hear you're having issues. Could you describe the problem? I'll create a support ticket and our team will get back to you within 2 hours.";
  }
  
  if (lower.includes("hour") || lower.includes("time") || lower.includes("when") || lower.includes("open")) {
    return "We're open Mon-Fri 9am-6pm EST. For urgent matters, our on-call team responds within 30 minutes 24/7.";
  }
  
  if (lower.includes("thank") || lower.includes("thanks")) {
    return "You're welcome! 😊 Is there anything else I can help you with?";
  }
  
  if (lower.includes("bye") || lower.includes("goodbye") || lower.includes("see you")) {
    return "Goodbye! Have a great day! 👋 Feel free to reach out anytime.";
  }

  // Default responses
  const defaults = [
    "Thanks for your message! Our team will get back to you shortly.",
    "I've noted your inquiry. Someone from our team will follow up soon.",
    "Great question! Let me check on that and get back to you.",
    "Thanks for reaching out. We'll review this and respond within 1 business day.",
  ];
  
  return defaults[Math.floor(Math.random() * defaults.length)];
}