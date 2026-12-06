import React, { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface ContextualHelpProps {
  title: string;
  purpose: string;
  changes: string;
  consequences: string;
}

export const ContextualHelp: React.FC<ContextualHelpProps> = ({
  title,
  purpose,
  changes,
  consequences,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center justify-center w-5 h-5 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
        aria-label={`Aide : ${title}`}
        title={`Aide : ${title}`}
      >
        <HelpCircle className="w-4 h-4" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4" onClick={() => setOpen(false)}>
          <div
            className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 shadow-xl space-y-3 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label="Fermer l'aide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
              <div>
                <p className="font-semibold text-slate-800">À quoi sert ce paramètre ?</p>
                <p>{purpose}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-800">Ce qu’il modifie</p>
                <p>{changes}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-800">Conséquences</p>
                <p>{consequences}</p>
              </div>
            </div>
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
};
