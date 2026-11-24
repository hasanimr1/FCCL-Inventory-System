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
  const [isManualCode, setIsManualCode] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);

  const isSelectedExisting = !!selectedCategoryCode;

  const extractCodeLetters = (code: string): string => {
    return code.replace(/^CAT-?/i, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  };

  const generateCategoryCode = (name: string): string => {
    if (!name.trim()) return '';
    const cleanLetters = name.replace(/[^a-zA-Z]/g, '').toUpperCase();
    if (!cleanLetters) return 'CAT-GEN';

    // Set of existing 3-letter keys
    const existing3LetterKeys = new Set(
      existingCategories
        .filter((c) => !isEditMode || c.code !== selectedCategoryCode)
        .map((c) => extractCodeLetters(c.code).slice(0, 3))
    );

    // Candidate 3-letter options derived from category name
    const candidateList: string[] = [];

    // 1. Words acronyms if multi-word
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 3) {
      candidateList.push((words[0][0] + words[1][0] + words[2][0]).toUpperCase());
    } else if (words.length === 2) {
      candidateList.push((words[0].slice(0, 2) + words[1][0]).toUpperCase());
      candidateList.push((words[0][0] + words[1].slice(0, 2)).toUpperCase());
    }

    // 2. Letters directly from cleanLetters
    if (cleanLetters.length >= 3) {
      candidateList.push(cleanLetters.slice(0, 3));
      if (cleanLetters.length >= 4) {
        candidateList.push(cleanLetters[0] + cleanLetters[1] + cleanLetters[3]);
        candidateList.push(cleanLetters[0] + cleanLetters[2] + cleanLetters[3]);
      }
      // 3. Consonants
      const consonants = cleanLetters.replace(/[AEIOU]/g, '');
      if (consonants.length >= 3) {
        candidateList.push(consonants.slice(0, 3));
      }
    }

    // Pick first candidate that doesn't collide
    for (const cand of candidateList) {
      if (cand.length === 3 && !existing3LetterKeys.has(cand)) {
        return `CAT-${cand}`;
      }
    }

    // If colliding, systematically change the 3rd letter
    const prefix2 = cleanLetters.length >= 2 ? cleanLetters.slice(0, 2) : (cleanLetters[0] || 'G') + 'X';
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    for (let i = 0; i < alphabet.length; i++) {
      const candidate3 = (prefix2 + alphabet[i]).slice(0, 3);
      if (!existing3LetterKeys.has(candidate3)) {
        return `CAT-${candidate3}`;
      }
    }

    // Fallback differentiator
    let num = 1;
    while (existing3LetterKeys.has(`C${num}`)) {
      num++;
    }
    return `CAT-C${num}`;
  };

  const handleNameChange = (name: string) => {
    setCategoryName(name);
    if (!isEditMode && !isManualCode) {
      setCategoryCode(generateCategoryCode(name));
    }
  };

  const handleSelectExisting = (code: string) => {
    setSelectedCategoryCode(code);
    if (!code) {
      setCategoryCode('');
      setCategoryName('');
      setCategoryDescription('');
      setIsManualCode(false);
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
    setIsManualCode(false);
    setErrors({});
    setSuccessMessage(null);
    setIsEditMode(false);
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    const codeLetters = extractCodeLetters(categoryCode);

    if (!categoryCode.trim() || !codeLetters) {
      errs.categoryCode = 'Category Code is mandatory.';
    } else if (
      !isEditMode &&
      existingCategories.some((c) => {
        const existingLetters = extractCodeLetters(c.code);
        return existingLetters === codeLetters || (codeLetters.length >= 3 && existingLetters.slice(0, 3) === codeLetters.slice(0, 3));
      })
    ) {
      errs.categoryCode = `The 3-letter code "${codeLetters.slice(0, 3)}" already exists. A unique 3-letter code must be used.`;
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

      {/* Row: Category Name & Category Code */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Category Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={categoryName}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="e.g. Industrial Sensor"
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228]"
          />
          <p className="text-[11px] text-slate-400 mt-1">Full descriptive item category name</p>
          {errors.categoryName && <p className="text-[11px] text-red-600 mt-1">{errors.categoryName}</p>}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-slate-700">
              Category Code <span className="text-red-500">*</span>
            </label>
            {!isEditMode && (
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                Auto-Generated
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={categoryCode}
              onChange={(e) => {
                setIsManualCode(true);
                setCategoryCode(e.target.value.toUpperCase());
              }}
              disabled={isEditMode}
              placeholder="e.g. CAT-IND"
              className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0c4228] disabled:bg-slate-100 uppercase font-mono font-semibold"
            />
            {!isEditMode && (
              <button
                type="button"
                onClick={() => {
                  setIsManualCode(false);
                  setCategoryCode(generateCategoryCode(categoryName));
                }}
                className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                title="Regenerate code from category name"
              >
                Auto
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Unique standard identifier code</p>
          {errors.categoryCode && <p className="text-[11px] text-red-600 mt-0.5">{errors.categoryCode}</p>}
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
