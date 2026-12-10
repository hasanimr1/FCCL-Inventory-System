import React, { useState, useEffect } from 'react';
import {
  Asset,
  Plant,
  PlantId,
  Rack,
} from '../types/inventory.ts';
import { formatPKR, getDeviceNumber } from '../utils/inventoryRules.ts';
import { FormModalWindow, ConfirmDialog } from './forms/index.ts';
import {
  Layers,
  Zap,
  Weight,
  CheckCircle2,
  Plus,
  Edit3,
  Trash2,
  AlertCircle,
} from 'lucide-react';

interface RackVisualizerViewProps {
  racks: Rack[];
  assets: Asset[];
  plants: Plant[];
  selectedPlant: PlantId | 'all';
  onInspectAsset: (asset: Asset) => void;
  onAddRack?: (rack: Omit<Rack, 'id'>) => Promise<void>;
  onUpdateRack?: (id: string, updated: Partial<Rack>) => Promise<void>;
  onDeleteRack?: (id: string) => Promise<void>;
}

export const RackVisualizerView: React.FC<RackVisualizerViewProps> = ({
  racks,
  assets,
  plants,
  selectedPlant,
  onInspectAsset,
  onAddRack,
  onUpdateRack,
  onDeleteRack,
}) => {
  const scopedRacks = racks.filter((r) => {
    if (selectedPlant !== 'all' && r.plantId !== selectedPlant) return false;
    return true;
  });

  const [activeRackId, setActiveRackId] = useState<string>(scopedRacks[0]?.id || '');
  const [activeFace, setActiveFace] = useState<'front' | 'rear'>('front');

  // CRUD Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRack, setEditingRack] = useState<Rack | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formLocation, setFormLocation] = useState('Datacenter Room 101');
  const [formPlantId, setFormPlantId] = useState<PlantId>('plant-1');
  const [formUHeight, setFormUHeight] = useState<42 | 48>(42);
  const [formMaxPower, setFormMaxPower] = useState(8000);
  const [formMaxWeight, setFormMaxWeight] = useState(900);
  const [formDirection, setFormDirection] = useState<'bottom-up' | 'top-down'>('bottom-up');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Rack | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (scopedRacks.length === 0) {
      setActiveRackId('');
      return;
    }
    if (!scopedRacks.some((r) => r.id === activeRackId)) {
      setActiveRackId(scopedRacks[0].id);
    }
  }, [racks, selectedPlant, activeRackId]);

  const currentRack = scopedRacks.find((r) => r.id === activeRackId) || scopedRacks[0];
  const rackAssets = currentRack
    ? assets.filter((a) => a.rackId === currentRack.id && (a.rackFace || 'front') === activeFace)
    : [];

  const totalPowerWatts = rackAssets.reduce(
    (acc, curr) => acc + (curr.customSpecs.powerDrawWatts || 250),
    0
  );
  const totalWeightKg = rackAssets.reduce(
    (acc, curr) => acc + (curr.customSpecs.weightKg || 15),
    0
  );

  const powerPct = Math.min(100, Math.round((totalPowerWatts / (currentRack?.maxPowerWatts || 8000)) * 100));
  const weightPct = Math.min(100, Math.round((totalWeightKg / (currentRack?.maxWeightKg || 900)) * 100));

  const maxU = currentRack?.uHeight || 42;
  const uSlots: number[] = [];
  if (currentRack?.direction === 'top-down') {
    for (let u = 1; u <= maxU; u++) uSlots.push(u);
  } else {
    for (let u = maxU; u >= 1; u--) uSlots.push(u);
  }

  const getAssetAtU = (u: number): Asset | undefined =>
    rackAssets.find((a) => {
      const start = a.rackUnitStart || 1;
      const height = a.rackUnitHeight || 1;
      return u >= start && u < start + height;
    });

  const openCreateModal = () => {
    setEditingRack(null);
    setFormCode(`RCK-${Math.floor(100 + Math.random() * 900)}`);
    setFormName('');
    setFormLocation('Datacenter Room 101');
    setFormPlantId(selectedPlant === 'all' ? 'plant-1' : selectedPlant);
    setFormUHeight(42);
    setFormMaxPower(8000);
    setFormMaxWeight(900);
    setFormDirection('bottom-up');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (rack: Rack) => {
    setEditingRack(rack);
    setFormCode(rack.code || '');
    setFormName(rack.name);
    setFormLocation(rack.locationRoom);
    setFormPlantId(rack.plantId);
    setFormUHeight(rack.uHeight);
    setFormMaxPower(rack.maxPowerWatts);
    setFormMaxWeight(rack.maxWeightKg);
    setFormDirection(rack.direction);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSaveRack = async () => {
    if (!formName.trim()) {
      setFormError('Rack name is required.');
      return;
    }
    if (formMaxPower <= 0 || formMaxWeight <= 0) {
      setFormError('Power and weight capacity must be positive numbers.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      if (editingRack && onUpdateRack) {
        await onUpdateRack(editingRack.id, {
          code: formCode.trim(),
          name: formName.trim(),
          locationRoom: formLocation.trim(),
          plantId: formPlantId,
          uHeight: formUHeight,
          maxPowerWatts: Number(formMaxPower),
          maxWeightKg: Number(formMaxWeight),
          direction: formDirection,
        });
      } else if (onAddRack) {
        await onAddRack({
          code: formCode.trim(),
          name: formName.trim(),
          locationRoom: formLocation.trim(),
          plantId: formPlantId,
          uHeight: formUHeight,
          maxPowerWatts: Number(formMaxPower),
          maxWeightKg: Number(formMaxWeight),
          direction: formDirection,
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save rack.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !onDeleteRack) return;
    setIsSubmitting(true);
    setActionError(null);
    try {
      await onDeleteRack(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete rack.');
      setDeleteTarget(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* View Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
            <span>Datacenter Infrastructure</span>
            <span aria-hidden="true">·</span>
            <span>Physical Elevation Layout</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight mt-1">
            42U / 48U Interactive Rack Visualizer
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Visual rack elevation mapping front and rear equipment faces, occupied U-positions, real-time power draw, and collision prevention.
          </p>
        </div>

        {/* Rack Selector, Face Switch & CRUD Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {scopedRacks.length > 0 && (
            <>
              <select
                aria-label="Select Rack"
                value={activeRackId}
                onChange={(e) => setActiveRackId(e.target.value)}
                className="text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-800 font-medium focus:outline-none"
              >
                {scopedRacks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.uHeight}U)
                  </option>
                ))}
              </select>

              <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setActiveFace('front')}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    activeFace === 'front'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Front Face
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFace('rear')}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    activeFace === 'rear'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Rear Face
                </button>
              </div>
            </>
          )}

          {currentRack && onUpdateRack && (
            <button
              type="button"
              onClick={() => openEditModal(currentRack)}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Rack</span>
            </button>
          )}

          {currentRack && onDeleteRack && (
            <button
              type="button"
              onClick={() => setDeleteTarget(currentRack)}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}

          {onAddRack && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Rack</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            {actionError}
          </span>
          <button type="button" onClick={() => setActionError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {!currentRack ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3 shadow-sm">
          <Layers className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-sm font-bold text-slate-800">No Server Racks in Database</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Add your first datacenter enclosure to track rack U-positions, power draw, and structural weight limits in MySQL.
          </p>
          {onAddRack && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0c4228] hover:bg-[#08301d] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Rack</span>
            </button>
          )}
        </div>
      ) : (
        /* Main Grid: Rack Specs + Visual Elevation Diagram */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Col: Rack Telemetry & Capacity */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                    {plants.find((p) => p.id === currentRack.plantId)?.code || currentRack.plantId}
                  </span>
                  {currentRack.code && (
                    <span className="text-[10px] font-mono text-slate-500">{currentRack.code}</span>
                  )}
                </div>
                <h2 className="text-base font-bold text-slate-900 mt-1">{currentRack.name}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{currentRack.locationRoom || 'Datacenter'}</p>
              </div>

              {/* Power Load Gauge */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between font-medium">
                  <span className="text-slate-600 flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-amber-500" /> Power Load
                  </span>
                  <span className="font-mono text-slate-900">
                    {totalPowerWatts}W / {currentRack.maxPowerWatts}W ({powerPct}%)
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      powerPct > 85 ? 'bg-rose-500' : powerPct > 70 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${powerPct}%` }}
                  />
                </div>
              </div>

              {/* Weight Load Gauge */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between font-medium">
                  <span className="text-slate-600 flex items-center gap-1">
                    <Weight className="w-3.5 h-3.5 text-slate-500" /> Structural Weight
                  </span>
                  <span className="font-mono text-slate-900">
                    {totalWeightKg.toFixed(1)}kg / {currentRack.maxWeightKg}kg ({weightPct}%)
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      weightPct > 85 ? 'bg-rose-500' : 'bg-slate-700'
                    }`}
                    style={{ width: `${weightPct}%` }}
                  />
                </div>
              </div>

              {/* Occupancy Summary */}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-center text-xs">
                <div className="p-2 rounded bg-slate-50 border border-slate-100">
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Mounted Assets</span>
                  <span className="font-mono font-bold text-slate-900 text-base">{rackAssets.length}</span>
                </div>
                <div className="p-2 rounded bg-slate-50 border border-slate-100">
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Total U-Height</span>
                  <span className="font-mono font-bold text-slate-900 text-base">{currentRack.uHeight}U</span>
                </div>
              </div>

              {/* Collision Validation Note */}
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Collision Prevention Active
                </div>
                <p className="text-[11px] text-emerald-700">
                  Fractional U logic prevents dual-device overlapping on the same face.
                </p>
              </div>
            </div>
          </div>

          {/* Right Col: Interactive Elevation Diagram */}
          <div className="lg:col-span-8">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-lg">
              <div className="flex items-center justify-between text-slate-300 text-xs pb-3 border-b border-slate-800">
                <span className="font-mono font-semibold uppercase tracking-wider">
                  Elevation: {currentRack.name} ({activeFace.toUpperCase()})
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Units 1 to {maxU} · Standard 19&quot; EIA-310 Enclosure
                </span>
              </div>

              <div className="mt-4 border-2 border-slate-700 rounded-lg p-2 bg-slate-950 max-h-[680px] overflow-y-auto space-y-0.5">
                {uSlots.map((u) => {
                  const asset = getAssetAtU(u);
                  const isStartU = asset && asset.rackUnitStart === u;
                  const isInsideAsset = asset && asset.rackUnitStart !== u;

                  if (isInsideAsset) {
                    return null;
                  }

                  if (isStartU) {
                    const height = asset.rackUnitHeight || 1;
                    const pixelHeight = Math.max(34, height * 34);

                    return (
                      <div
                        key={`u-${u}`}
                        onClick={() => onInspectAsset(asset)}
                        style={{ minHeight: `${pixelHeight}px` }}
                        className="rounded border border-slate-600 bg-slate-800/90 hover:bg-slate-800 cursor-pointer p-2 flex items-center justify-between text-xs transition-colors shadow-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-[11px] font-bold text-amber-400 bg-slate-900/80 px-1.5 py-0.5 rounded border border-slate-700">
                            U{u}{height > 1 ? `-U${u + height - 1}` : ''}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white text-xs bg-slate-900 px-1.5 py-0.5 rounded">
                                Device #{getDeviceNumber(asset, assets)}
                              </span>
                              <span className="text-[11px] text-slate-300 font-medium">{asset.model}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              SN: {asset.serialNumber} · {asset.category} · {asset.customSpecs.powerDrawWatts || 250}W
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {asset.liveStatus === 'Online' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              ONLINE
                            </span>
                          ) : asset.liveStatus === 'Offline' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-400 bg-orange-950/60 border border-orange-800/60 px-2 py-0.5 rounded">
                              <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                              OFFLINE
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                              STANDBY
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-slate-400">
                            {formatPKR(asset.costPKR)}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={`u-${u}`}
                      className="h-7 border border-dashed border-slate-800 rounded bg-slate-900/30 hover:bg-slate-800/20 px-2 flex items-center justify-between text-[11px] text-slate-500"
                    >
                      <span className="font-mono text-[10px] text-slate-600">U{u}</span>
                      <span className="text-[10px] text-slate-600 italic">Available Slot</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Rack Modal */}
      <FormModalWindow
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onRequestCancel={() => setIsModalOpen(false)}
        title={editingRack ? 'Edit Server Rack' : 'Add New Server Rack'}
        badgeText={editingRack ? `Editing · ${editingRack.code || editingRack.name}` : 'New enclosure'}
        badgeType={editingRack ? 'amber' : 'green'}
        maxWidthClass="max-w-xl"
        isSubmitting={isSubmitting}
        primaryActionLabel={isSubmitting ? 'Saving...' : editingRack ? 'Update Rack' : 'Save Rack'}
        onPrimaryAction={handleSaveRack}
      >
        {formError && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold rounded-lg">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="rack-code" className="block text-xs font-bold text-slate-700 mb-1">
              Rack Code
            </label>
            <input
              id="rack-code"
              type="text"
              value={formCode}
              onChange={(e) => setFormCode(e.target.value)}
              placeholder="RCK-A01"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label htmlFor="rack-name" className="block text-xs font-bold text-slate-700 mb-1">
              Rack Name <span className="text-red-500">*</span>
            </label>
            <input
              id="rack-name"
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Rack A01 — Main Production Servers"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2"
              required
            />
          </div>

          <div>
            <label htmlFor="rack-location" className="block text-xs font-bold text-slate-700 mb-1">
              Location / Room
            </label>
            <input
              id="rack-location"
              type="text"
              value={formLocation}
              onChange={(e) => setFormLocation(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="rack-uheight" className="block text-xs font-bold text-slate-700 mb-1">
              U-Height
            </label>
            <select
              id="rack-uheight"
              value={formUHeight}
              onChange={(e) => setFormUHeight(Number(e.target.value) as 42 | 48)}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              <option value={42}>42U Standard</option>
              <option value={48}>48U High Density</option>
            </select>
          </div>

          <div>
            <label htmlFor="rack-power" className="block text-xs font-bold text-slate-700 mb-1">
              Max Power (Watts)
            </label>
            <input
              id="rack-power"
              type="number"
              min={500}
              value={formMaxPower}
              onChange={(e) => setFormMaxPower(Number(e.target.value))}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label htmlFor="rack-weight" className="block text-xs font-bold text-slate-700 mb-1">
              Max Weight (kg)
            </label>
            <input
              id="rack-weight"
              type="number"
              min={100}
              value={formMaxWeight}
              onChange={(e) => setFormMaxWeight(Number(e.target.value))}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label htmlFor="rack-direction" className="block text-xs font-bold text-slate-700 mb-1">
              Numbering Direction
            </label>
            <select
              id="rack-direction"
              value={formDirection}
              onChange={(e) => setFormDirection(e.target.value as 'bottom-up' | 'top-down')}
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white"
            >
              <option value="bottom-up">Bottom-Up (EIA-310)</option>
              <option value="top-down">Top-Down</option>
            </select>
          </div>
        </div>
      </FormModalWindow>

      <ConfirmDialog
        isOpen={deleteTarget !== null}
        title="Delete Server Rack"
        message={`Delete rack "${deleteTarget?.name}" from the database? Any mounted devices will be detached.`}
        confirmLabel="Delete"
        dismissLabel="Cancel"
        variant="warning"
        isProcessing={isSubmitting}
        onConfirm={handleConfirmDelete}
        onDismiss={() => setDeleteTarget(null)}
      />
    </div>
  );
};
