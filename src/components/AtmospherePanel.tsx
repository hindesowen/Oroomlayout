import React from 'react';
import { AtmosphereSettings } from '../types/room';
import { Moon, Sparkles, Sun } from 'lucide-react';

interface AtmospherePanelProps {
  atmosphere: AtmosphereSettings;
  onChange: (patch: Partial<AtmosphereSettings>) => void;
  onReset: () => void;
}

export const AtmospherePanel: React.FC<AtmospherePanelProps> = ({
  atmosphere,
  onChange,
  onReset,
}) => {
  const isRealistic = atmosphere.lightingMode === 'realistic';

  return (
    <div className="inspector-body">
      <div>
        <div className="sub-title" style={{ marginBottom: 5 }}>
          Lighting Mode
        </div>
        <div className="view-tabs" style={{ width: '100%' }}>
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={!isRealistic ? 'active' : ''}
            onClick={() => onChange({ lightingMode: 'even' })}
          >
            <Sparkles size={12} /> Even Studio
          </button>
          <button
            type="button"
            style={{ flex: 1, justifyContent: 'center' }}
            className={isRealistic ? 'active' : ''}
            onClick={() => onChange({ lightingMode: 'realistic' })}
          >
            <Sun size={12} /> Realistic
          </button>
        </div>
      </div>

      {isRealistic && (
        <div>
          <div className="sub-title" style={{ marginBottom: 5 }}>
            Time of Day (Invisible Roof Active)
          </div>
          <div className="view-tabs" style={{ width: '100%' }}>
            <button
              type="button"
              style={{ flex: 1, justifyContent: 'center' }}
              className={atmosphere.timeOfDay === 'day' ? 'active' : ''}
              onClick={() => onChange({ timeOfDay: 'day' })}
            >
              <Sun size={12} /> Day (Windows Only)
            </button>
            <button
              type="button"
              style={{ flex: 1, justifyContent: 'center' }}
              className={atmosphere.timeOfDay === 'night' ? 'active' : ''}
              onClick={() => onChange({ timeOfDay: 'night' })}
            >
              <Moon size={12} /> Night (Lamps + TV)
            </button>
          </div>
          <p className="muted-tip" style={{ marginTop: 5 }}>
            {atmosphere.timeOfDay === 'day'
              ? 'Invisible ceiling blocks top light so sunlight streams strictly through windows.'
              : 'Night mode: placed lights, bedside lamps, and TV screens illuminate the room.'}
          </p>
        </div>
      )}

      <label>
        Sun / Moon Azimuth ({atmosphere.sunAzimuth}°)
        <input
          type="range"
          min={0}
          max={359}
          value={atmosphere.sunAzimuth}
          onChange={(e) => onChange({ sunAzimuth: Number(e.target.value) })}
        />
      </label>

      <label>
        Sun / Moon Angle ({atmosphere.sunElevation}°)
        <input
          type="range"
          min={15}
          max={85}
          value={atmosphere.sunElevation}
          onChange={(e) => onChange({ sunElevation: Number(e.target.value) })}
        />
      </label>

      <label>
        Exposure ({atmosphere.exposure.toFixed(2)})
        <input
          type="range"
          min={0.65}
          max={1.55}
          step={0.02}
          value={atmosphere.exposure}
          onChange={(e) => onChange({ exposure: Number(e.target.value) })}
        />
      </label>

      <label>
        Ambient Fill ({atmosphere.ambient.toFixed(2)})
        <input
          type="range"
          min={0.2}
          max={1.4}
          step={0.05}
          value={atmosphere.ambient}
          onChange={(e) => onChange({ ambient: Number(e.target.value) })}
        />
      </label>

      <label>
        Color Warmth ({atmosphere.warmth >= 0 ? `+${atmosphere.warmth.toFixed(1)}` : atmosphere.warmth.toFixed(1)})
        <input
          type="range"
          min={-0.8}
          max={0.8}
          step={0.05}
          value={atmosphere.warmth}
          onChange={(e) => onChange({ warmth: Number(e.target.value) })}
        />
      </label>

      <button type="button" className="secondary-btn" onClick={onReset}>
        Reset Studio Lighting
      </button>
    </div>
  );
};
