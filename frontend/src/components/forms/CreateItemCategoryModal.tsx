import React, { useState } from 'react';
import { FormModalWindow } from './FormModalWindow.tsx';
import { ItemCategory } from '../../types/inventory.ts';

interface CreateItemCategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingCategories: ItemCategory[];
  onSaveCategory: (cat: ItemCategory) => void;
}

export const CreateItemCategoryModal: React.FC<CreateItemCategoryModalProps> = ({
  isOpen,
  onClose,
  existingCategories,
  onSaveCategory,
}) => {
  const [selectedCategoryCode, setSelectedCategoryCode] = useState<string>('');
  const [categoryCode, setCategoryCode] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);

  const isSelectedExisting = !!selectedCategoryCode;

  const handleSelectExisting = (code: string) => {
    setSelectedCategoryCode(code);
    if (!code) {
      setCategoryCode('');
      setCategoryName('');
      setCategoryDescription('');
      setIsEditMode(false);
      return;
    }
    const cat = existingCategories.find((c) => c.code === code);
    if (cat) {
      setCategoryCode(cat.code);
      setCategoryName(cat.name);
      setCategoryDescription(cat.description);
      setIsEditMode(true);
    }
  };

  const handleClear = () => {
    setSelectedCategoryCode('');
    setCategoryCode('');
    setCategoryName('');
    setCategoryDescription('');
    setErrors({});
    setSuccessMessage(null);
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!categoryCode.trim()) {
      errs.categoryCode = 'Category Code is mandatory.';
    } else if (!isEditMode && existingCategories.some((c) => c.code.toLowerCase() === categoryCode.trim().toLowerCase())) {
      errs.categoryCode = 'Category Code already exists. Cannot repeat an existing code.';
    }

    if (!categoryName.trim()) {
      errs.categoryName = 'Category Name is mandatory.';
    }

    if (!categoryDescription.trim()) {
      errs.categoryDescription = 'Category Description is mandatory.';
    } else if (categoryDescription.length > 250) {
      errs.categoryDescription = 'Description cannot exceed 250 characters.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = () => {
    if (!validate()) return;

    const newCat: ItemCategory = {
      code: categoryCode.trim().toUpperCase(),
      name: categoryName.trim(),
      description: categoryDescription.trim(),
    };

    onSaveCategory(newCat);
    setSuccessMessage(`Category "${newCat.name}" (${newCat.code}) saved successfully!`);
    setTimeout(() => {
      onClose();
      handleClear();
    }, 1200);
  };

  return (
    <FormModalWindow
      isOpen={isOpen}
      onClose={onClose}
      title="Create Item Category"
      badgeText={isEditMode ? 'Editing category' : 'New category entry'}
      badgeType={isEditMode ? 'amber' : 'green'}
      maxWidthClass="max-w-2xl"
      topRightControl={
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 font-medium">Item Category (Optional)</label>
          <select
            value={selectedCategoryCode}
            onChange={(e) => handleSelectExisting(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:border-[#0c4228]"
          >
            <option value="">Select existing category (optional)...</option>
            {existingCategories.map((cat) => (
              <option key={cat.code} value={cat.code}>
                {cat.name} ({cat.code})
              </option>
            ))}
          </select>
        </div>
      }
      onAddNew={handleClear}
      addNewLabel="+ Add New"
      onEdit={() => setIsEditMode(true)}
      canEdit={isSelectedExisting}
      onViewAudit={() => alert(`Category Audit: Code=${categoryCode}, Name=${categoryName}`)}
      canViewAudit={isSelectedExisting}
      primaryActionLabel={isEditMode ? 'Update Category' : 'Save Category'}
      onPrimaryAction={handleSave}
    >
      {successMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg flex items-center justify-between">
          <span>{successMessage}</span>
        </div>
      )}

      {/* Row: Category Code & Category Name */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Category Code <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={categoryCode}
            onChange={(e) => setCategoryCode(e.target.value)}
            disabled={isEditMode}
            placeholder="e.g. CAT-HDW"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100 uppercase"
          />
          <p className="text-[11px] text-slate-400 mt-1">Unique code, e.g. CAT-HDW</p>
          {errors.categoryCode && <p className="text-[11px] text-red-600 mt-0.5">{errors.categoryCode}</p>}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Category Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={categoryName}
            onChange={(e) => setCategoryName(e.target.value)}
            placeholder="Enter category name"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
          {errors.categoryName && <p className="text-[11px] text-red-600 mt-1">{errors.categoryName}</p>}
        </div>
      </div>

      {/* Category Description */}
      <div>
        <div className="flex justify-between items-center mb-1">
          <label className="text-xs font-bold text-slate-700">
            Category Description <span className="text-red-500">*</span>
          </label>
          <span className="text-[11px] font-mono text-slate-400">
            {categoryDescription.length} / 250
          </span>
        </div>
        <textarea
          rows={4}
          maxLength={250}
          value={categoryDescription}
          onChange={(e) => setCategoryDescription(e.target.value)}
          placeholder="Describe what items belong to this category"
          className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] resize-none"
        />
        {errors.categoryDescription && (
          <p className="text-[11px] text-red-600 mt-0.5">{errors.categoryDescription}</p>
        )}
      </div>
    </FormModalWindow>
  );
};
