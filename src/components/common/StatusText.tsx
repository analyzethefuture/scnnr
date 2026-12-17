import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, Info, ShieldAlert } from 'lucide-react';

export type SemanticTone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

interface StatusTextProps {
  tone: SemanticTone;
  label: string;
}

export const StatusText: React.FC<StatusTextProps> = ({ tone, label }) => {
  const config: Record<SemanticTone, { color: string; Icon: React.ComponentType<{ className?: string }> }> = {
    success: { color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    warning: { color: 'text-amber-700 dark:text-amber-400', Icon: Clock },
    danger: { color: 'text-red-700 dark:text-red-400', Icon: ShieldAlert },
    accent: { color: 'text-teal-700 dark:text-teal-400', Icon: Info },
    neutral: { color: 'text-slate-600 dark:text-slate-400', Icon: AlertTriangle },
  };

  const { color, Icon } = config[tone];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};
