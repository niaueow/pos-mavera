import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { AdminMenuItem } from '../../types/menu';
import { formatIDR } from '../../utils/currency';
import { Switch } from '../ui/Switch';
import { MenuThumbnail } from './MenuThumbnail';

interface MenuTableProps {
  menus: AdminMenuItem[];
  /** Menu ids whose availability PATCH is in flight (their switch is disabled). */
  togglingIds: ReadonlySet<number>;
  onToggleAvailability: (menu: AdminMenuItem, next: boolean) => void;
  onEdit: (menu: AdminMenuItem, trigger: HTMLButtonElement) => void;
  onDelete: (menu: AdminMenuItem, trigger: HTMLButtonElement) => void;
}

const CategoryPill: React.FC<{ category: string }> = ({ category }) => (
  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-muted border border-border text-[11px] font-bold text-ink whitespace-nowrap">
    {category}
  </span>
);

interface RowActionProps {
  menu: AdminMenuItem;
  onEdit: MenuTableProps['onEdit'];
  onDelete: MenuTableProps['onDelete'];
}

const RowActions: React.FC<RowActionProps> = ({ menu, onEdit, onDelete }) => (
  <div className="flex items-center gap-2">
    <button
      type="button"
      onClick={(e) => onEdit(menu, e.currentTarget)}
      className="w-10 h-10 rounded-xl border border-border bg-surface text-ink flex items-center justify-center hover:bg-surface-muted transition-smooth"
      aria-label={`Edit ${menu.name}`}
      title="Edit"
    >
      <Pencil className="w-4 h-4" />
    </button>
    <button
      type="button"
      onClick={(e) => onDelete(menu, e.currentTarget)}
      className="w-10 h-10 rounded-xl bg-danger-surface text-danger flex items-center justify-center hover:bg-danger/15 transition-smooth"
      aria-label={`Hapus ${menu.name}`}
      title="Hapus"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  </div>
);

interface StockSwitchProps {
  menu: AdminMenuItem;
  isToggling: boolean;
  onToggle: MenuTableProps['onToggleAvailability'];
}

const StockSwitch: React.FC<StockSwitchProps> = ({ menu, isToggling, onToggle }) => {
  const labelId = `menu-stock-label-${menu.id}`;
  return (
    <div className="flex items-center gap-2.5">
      <Switch
        checked={menu.is_available}
        disabled={isToggling}
        onChange={(next) => onToggle(menu, next)}
        aria-label={`Stok ${menu.name}`}
        aria-describedby={labelId}
      />
      <span id={labelId} className="text-xs font-semibold text-ink-muted">
        {menu.is_available ? 'Tersedia' : 'Habis'}
      </span>
    </div>
  );
};

/** Desktop: table. Below `md`: stacked cards with the same data and actions. */
export const MenuTable: React.FC<MenuTableProps> = ({
  menus,
  togglingIds,
  onToggleAvailability,
  onEdit,
  onDelete,
}) => {
  return (
    <>
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-surface-muted text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              <th scope="col" className="px-5 py-3 w-20">Foto</th>
              <th scope="col" className="px-5 py-3">Nama Menu</th>
              <th scope="col" className="px-5 py-3">Kategori</th>
              <th scope="col" className="px-5 py-3">Harga</th>
              <th scope="col" className="px-5 py-3">Stok</th>
              <th scope="col" className="px-5 py-3 w-32">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {menus.map((menu) => {
              const dim = menu.is_available ? '' : 'opacity-50';
              return (
                <tr key={menu.id} className={menu.is_available ? 'bg-surface' : 'bg-surface-subtle'}>
                  <td className="px-5 py-2.5">
                    <MenuThumbnail url={menu.image_url} alt={menu.name} />
                  </td>
                  <td className="px-5 py-2.5 max-w-[280px]">
                    <span
                      className={`block truncate text-sm font-semibold text-ink ${dim}`}
                      title={menu.name}
                    >
                      {menu.name}
                    </span>
                  </td>
                  <td className={`px-5 py-2.5 ${dim}`}>
                    <CategoryPill category={menu.category} />
                  </td>
                  <td className={`px-5 py-2.5 text-sm font-bold text-ink whitespace-nowrap ${dim}`}>
                    {formatIDR(menu.price)}
                  </td>
                  <td className="px-5 py-2.5">
                    <StockSwitch
                      menu={menu}
                      isToggling={togglingIds.has(menu.id)}
                      onToggle={onToggleAvailability}
                    />
                  </td>
                  <td className="px-5 py-2.5">
                    <RowActions menu={menu} onEdit={onEdit} onDelete={onDelete} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <ul className="md:hidden divide-y divide-border">
        {menus.map((menu) => {
          const dim = menu.is_available ? '' : 'opacity-50';
          return (
            <li
              key={menu.id}
              className={`p-4 flex gap-3 ${menu.is_available ? 'bg-surface' : 'bg-surface-subtle'}`}
            >
              <MenuThumbnail url={menu.image_url} alt={menu.name} />
              <div className="flex-1 min-w-0 space-y-2">
                <div className={`space-y-1 ${dim}`}>
                  <p className="text-sm font-semibold text-ink truncate" title={menu.name}>
                    {menu.name}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <CategoryPill category={menu.category} />
                    <span className="text-sm font-bold text-ink">{formatIDR(menu.price)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <StockSwitch
                    menu={menu}
                    isToggling={togglingIds.has(menu.id)}
                    onToggle={onToggleAvailability}
                  />
                  <RowActions menu={menu} onEdit={onEdit} onDelete={onDelete} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
};

/** Loading placeholder: 6 skeleton rows. */
export const MenuTableSkeleton: React.FC = () => (
  <div className="divide-y divide-border" aria-hidden="true">
    {Array.from({ length: 6 }).map((_, index) => (
      <div key={index} className="flex items-center gap-4 px-5 py-3 animate-pulse">
        <div className="w-14 h-14 rounded-xl bg-surface-muted shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-1/2 max-w-[240px] rounded bg-surface-muted" />
          <div className="h-3 w-1/4 max-w-[120px] rounded bg-surface-muted md:hidden" />
        </div>
        <div className="hidden md:block h-5 w-20 rounded-full bg-surface-muted" />
        <div className="hidden md:block h-3.5 w-16 rounded bg-surface-muted" />
        <div className="h-7 w-12 rounded-full bg-surface-muted" />
        <div className="hidden md:flex gap-2">
          <div className="w-10 h-10 rounded-xl bg-surface-muted" />
          <div className="w-10 h-10 rounded-xl bg-surface-muted" />
        </div>
      </div>
    ))}
  </div>
);

export default MenuTable;
