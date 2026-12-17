export async function requestAiReceiptAnalysis(payload: {
  ocrText: string;
  imageBase64?: string;
  mimeType?: string;
  qrUrl?: string | null;
}) {
  const res = await fetch('/api/ai/analyze-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'AI receipt analysis failed.');
  }
  return data;
}

export async function requestAiQuestionInterpretation(prompt: string, options?: string[]) {
  const res = await fetch('/api/ai/analyze-question', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, options }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'AI question analysis failed.');
  }
  return data.interpretation;
}

export async function requestAiInsights() {
  const res = await fetch('/api/ai/insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'AI spending insights unavailable.');
  }
  return data as {
    insights: {
      headline: string;
      observedPatterns: string[];
      savingsOpportunities: string[];
      dataSufficiencyWarning?: string;
    };
    opportunities: {
      opportunities: Array<{ title: string; action: string; urgency: string }>;
    };
  };
}
