import React, { useEffect, useMemo, useState } from 'react';
import { CATEGORY_LABELS, FURNITURE_CATALOG } from '../data/catalog';
import { FurnitureCatalogItem, FurnitureCategory } from '../types/room';
import { getCachedThumbnails, scheduleLazyThumbnails } from '../engine/furniture3D';
import { Plus, Search } from 'lucide-react';

interface AssetBrowserProps {
  onAddFurniture: (
    spec: FurnitureCatalogItem,
    preset?: {
      label: string;
      width: number;
      depth: number;
      height: number;
      elevation?: number;
      variant?: string;
      tvSize?: number;
    }
  ) => void;
}

export const AssetBrowser: React.FC<AssetBrowserProps> = ({ onAddFurniture }) => {
  const [category, setCategory] = useState<FurnitureCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [expandedType, setExpandedType] = useState<string | null>(null);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>(() => ({
    ...getCachedThumbnails(),
  }));

  const expandedSpec = useMemo(() => {
    if (!expandedType) return null;
    return (
      FURNITURE_CATALOG.find(
        (spec) => `${spec.category}-${spec.type}-${spec.defaultVariant || spec.label}` === expandedType
      ) ?? null
    );
  }, [expandedType]);

  useEffect(() => {
    return scheduleLazyThumbnails(FURNITURE_CATALOG, expandedSpec, setThumbnails);
  }, [expandedSpec]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FURNITURE_CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.presets?.some((p) => p.label.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  return (
    <div className="asset-browser">
      <div className="asset-search-row">
        <Search size={13} className="search-ico" />
        <input
          type="text"
          placeholder="Search couches, shelves, appliances..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="asset-cat-pills">
        {CATEGORY_LABELS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`mini-chip ${category === c.id ? 'active' : ''}`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="asset-thumb-grid">
        {filtered.map((spec) => {
          const thumbUrl =
            thumbnails[`${spec.type}::variant::${spec.defaultVariant || 'default'}`] ||
            thumbnails[spec.type];
          const cardKey = `${spec.category}-${spec.type}-${spec.defaultVariant || spec.label}`;
          const isExp = expandedType === cardKey;
          return (
            <div key={cardKey} className="asset-thumb-card">
              <button
                type="button"
                className="asset-thumb-main"
                onClick={() => onAddFurniture(spec)}
                title={`${spec.description} — Click to place`}
              >
                <div className="asset-thumb-img-wrap">
                  {thumbUrl ? (
                    <img src={thumbUrl} alt={spec.label} />
                  ) : (
                    <div className="asset-thumb-fallback">{spec.label}</div>
                  )}
                  <span className="asset-add-badge">
                    <Plus size={12} />
                  </span>
                </div>
                <div className="asset-thumb-meta">
                  <strong>{spec.label}</strong>
                  <small>
                    {spec.width}×{spec.depth}×{spec.height}&quot;
                  </small>
                </div>
              </button>

              {spec.presets && spec.presets.length > 0 && (
                <button
                  type="button"
                  className="asset-variants-toggle"
                  onClick={() => setExpandedType(isExp ? null : cardKey)}
                >
                  {isExp ? 'Hide shapes/sizes ▲' : `${spec.presets.length} shapes/sizes ▾`}
                </button>
              )}

              {isExp && spec.presets && (
                <div className="asset-variant-strip">
                  {spec.presets.map((pr) => {
                    const pThumb = thumbnails[`${spec.type}::${pr.label}`];
                    return (
                      <button
                        key={pr.label}
                        type="button"
                        className="asset-variant-btn"
                        onClick={() => onAddFurniture(spec, pr)}
                      >
                        {pThumb && <img src={pThumb} alt={pr.label} />}
                        <span>{pr.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
