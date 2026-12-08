import React from 'react';
import { History } from 'lucide-react';

/**
 * Placeholder for /staff/history (Riwayat Pesanan).
 * To be replaced by the real history page (owner: Sabira).
 */
export const StaffHistoryPlaceholderPage: React.FC = () => {
  return (
    <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
      <div className="bg-surface rounded-2xl border border-border p-12 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-brand-subtle flex items-center justify-center mx-auto">
          <History className="w-6 h-6 text-ink" aria-hidden="true" />
        </div>
        <h2 className="text-base font-extrabold text-ink">Riwayat sedang disiapkan</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Daftar pesanan yang sudah selesai akan tampil di halaman ini.
        </p>
      </div>
    </main>
  );
};

export default StaffHistoryPlaceholderPage;
