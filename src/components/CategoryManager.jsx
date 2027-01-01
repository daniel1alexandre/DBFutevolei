import React, { useState } from 'react';
import { Layers, Plus, Edit2, Trash2, CheckCircle2, DollarSign, Users, Award, ListPlus } from 'lucide-react';
import GeneralFees from './GeneralFees';
import { UNLIMITED_TEAMS, getGeneralFees, getMaxTeams, getMissingDefaultCategories, hasOwnFee, parseFee, repriceCategory } from '../types/tournament';

export default function CategoryManager({ 
  categories, 
  setCategories, 
  teams, 
  setTeams,
  canFinancial = false,
  selectedCategoryId, 
  setSelectedCategoryId,
  onGoToTeams,
  isReadOnly = false
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);

  const [applyToPending, setApplyToPending] = useState(true);

  const [formData, setFormData] = useState({
    name: '',
    shortName: '',
    description: '',
    entryFee: 70, // por atleta
    secondCategoryFee: 50, // valor opcional para 2ª categoria
    maxTeams: 16,
    unlimited: false,
    pointsToWin: 18,
    setsToWin: 1,
    twoPointDifference: true,
    color: '#F59E0B',
    customFee: false,
  });

  const general = getGeneralFees(categories);
  const missingDefaults = getMissingDefaultCategories(categories).map(c => (general ? { ...c, ...general, customFee: false } : c));

  const handleAddDefaults = () => {
    setCategories([...categories, ...missingDefaults]);
    if (categories.length === 0) setSelectedCategoryId(missingDefaults[0].id);
  };

  const openCreateModal = () => {
    setEditingCategory(null);
    setFormData({
      name: '',
      shortName: '',
      description: '',
      entryFee: general?.entryFee ?? 70,
      secondCategoryFee: general ? general.secondCategoryFee ?? '' : 50,
      maxTeams: 16,
      unlimited: false,
      pointsToWin: 18,
      setsToWin: 1,
      twoPointDifference: true,
      color: '#F59E0B',
      customFee: false,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (cat) => {
    setEditingCategory(cat);
    setFormData({
      name: cat.name,
      shortName: cat.shortName,
      description: cat.description || '',
      entryFee: cat.entryFee ?? 70,
      secondCategoryFee: cat.secondCategoryFee !== undefined && cat.secondCategoryFee !== null ? cat.secondCategoryFee : '',
      maxTeams: getMaxTeams(cat) ?? 16,
      unlimited: getMaxTeams(cat) === null,
      pointsToWin: cat.pointsToWin || 18,
      setsToWin: cat.setsToWin || 1,
      twoPointDifference: cat.twoPointDifference ?? true,
      color: cat.color || '#F59E0B',
      customFee: hasOwnFee(cat, general),
    });
    setApplyToPending(true);
    setIsModalOpen(true);
  };

  const { unlimited, ...fields } = formData;
  const dataToSave = {
    ...fields,
    maxTeams: unlimited ? UNLIMITED_TEAMS : Number(formData.maxTeams) || 16,
    entryFee: Number(formData.entryFee || 0),
    secondCategoryFee: parseFee(formData.secondCategoryFee),
  };

  const enrolledCount = editingCategory ? teams.filter(t => t.categoryId === editingCategory.id).length : 0;
  const repriced = editingCategory && canFinancial
    ? repriceCategory(teams, editingCategory, { ...editingCategory, ...dataToSave })
    : { teams, count: 0 };

  const handleSave = (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    if (editingCategory) {
      setCategories(categories.map(c => c.id === editingCategory.id ? { ...c, ...dataToSave } : c));
      if (applyToPending && repriced.count > 0) setTeams(repriced.teams);
    } else {
      const newCat = {
        id: `cat-${Date.now()}`,
        ...dataToSave,
        shortName: formData.shortName || formData.name.substring(0, 4).toUpperCase(),
      };
      setCategories([...categories, newCat]);
      setSelectedCategoryId(newCat.id);
    }
    setIsModalOpen(false);
  };

  const handleDelete = (catId) => {
    const teamsInCat = teams.filter(t => t.categoryId === catId);
    if (teamsInCat.length > 0) {
      alert(`Não é possível excluir: existem ${teamsInCat.length} duplas cadastradas nesta categoria. Remova ou transfira as duplas primeiro.`);
      return;
    }
    if (window.confirm('Tem certeza que deseja excluir esta categoria?')) {
      const updated = categories.filter(c => c.id !== catId);
      setCategories(updated);
      if (selectedCategoryId === catId) {
        setSelectedCategoryId(updated[0]?.id || '');
      }
    }
  };

  const colors = [
    { label: 'Dourado / Âmbar', value: '#F59E0B' },
    { label: 'Amarelo Ouro', value: '#EAB308' },
    { label: 'Laranja Solar', value: '#F97316' },
    { label: 'Laranja Queimado', value: '#EA580C' },
    { label: 'Vermelho Vivo', value: '#EF4444' },
    { label: 'Carmim / Rubi', value: '#E11D48' },
    { label: 'Rosa Pink', value: '#EC4899' },
    { label: 'Fúcsia', value: '#D946EF' },
    { label: 'Roxo Imperial', value: '#8B5CF6' },
    { label: 'Violeta', value: '#7C3AED' },
    { label: 'Índigo Profundo', value: '#6366F1' },
    { label: 'Azul Royal', value: '#3B82F6' },
    { label: 'Azul Céu', value: '#0EA5E9' },
    { label: 'Ciano / Turquesa', value: '#06B6D4' },
    { label: 'Azul Petróleo (Teal)', value: '#14B8A6' },
    { label: 'Esmeralda', value: '#10B981' },
    { label: 'Verde Limão', value: '#84CC16' },
    { label: 'Verde Menta', value: '#22C55E' },
    { label: 'Bronze / Ocre', value: '#D97706' },
    { label: 'Cinza Titânio', value: '#64748B' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 glass-panel p-6 rounded-2xl">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold font-display text-white flex items-center gap-2">
            <Layers className="w-6 h-6 text-purple-400" />
            Categorias do Torneio
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Configure as categorias, valores de inscrição e regras de pontuação para o chaveamento.
          </p>
        </div>
        {!isReadOnly && (
          <div className="flex flex-wrap gap-2">
            {missingDefaults.length > 0 && (
              <button
                onClick={handleAddDefaults}
                title={missingDefaults.map(c => c.name).join(', ')}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-purple-500/40 text-purple-200 font-bold text-sm transition-all active:scale-95"
              >
                <ListPlus className="w-4 h-4" />
                Adicionar categorias padrão ({missingDefaults.length})
              </button>
            )}
            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-sm shadow-lg shadow-purple-500/20 transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              Nova Categoria
            </button>
          </div>
        )}
      </div>

      {categories.length > 0 && (
        <GeneralFees
          categories={categories}
          setCategories={setCategories}
          teams={teams}
          setTeams={setTeams}
          canFinancial={canFinancial}
          isReadOnly={isReadOnly}
        />
      )}

      {/* Grid of Categories or Empty State */}
      {categories.length === 0 ? (
        <div className="glass-panel p-12 rounded-3xl text-center space-y-4 max-w-xl mx-auto border border-purple-500/20">
          <div className="w-14 h-14 rounded-2xl bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center mx-auto">
            <Layers className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold text-white font-display">Nenhuma categoria cadastrada</h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            Cadastre as categorias para este torneio (por exemplo: Iniciante, Intermediário, C/D ou Open), com as regras de pontos e valor de inscrição.
          </p>
          {!isReadOnly && (
            <div>
              <button
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-purple-500/20 transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                Cadastrar 1ª Categoria
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
        {categories.map((cat) => {
          const categoryTeams = teams.filter(t => t.categoryId === cat.id);
          const paidTeams = categoryTeams.filter(t => t.paymentStatus === 'PAID_FULL');
          const isSelected = selectedCategoryId === cat.id;

          return (
            <div
              key={cat.id}
              onClick={() => {
                setSelectedCategoryId(cat.id);
                if (onGoToTeams) onGoToTeams();
              }}
              className={`relative rounded-2xl p-5 transition-all glass-panel border cursor-pointer ${
                isSelected ? 'border-purple-500 ring-2 ring-purple-500/20 bg-slate-900/90' : 'border-slate-800 hover:border-slate-700 hover:scale-[1.02]'
              }`}
            >
              {/* Color Bar Accent */}
              <div
                className="absolute top-0 left-0 right-0 h-1.5 rounded-t-2xl"
                style={{ backgroundColor: cat.color || '#F59E0B' }}
              />

              <div className="flex items-start justify-between gap-2 mt-1">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: cat.color || '#F59E0B' }}
                    />
                    <h3 className="font-bold text-lg text-white font-display">{cat.name}</h3>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 mt-1 inline-block">
                    {cat.shortName}
                  </span>
                </div>

                {!isReadOnly && (
                  // O cartão inteiro abre as duplas; estes botões não podem acionar isso
                  <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => openEditModal(cat)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 hover:text-white transition-colors"
                      title="Editar Categoria"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Editar
                    </button>
                    <button
                      onClick={() => handleDelete(cat.id)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-400 transition-colors"
                      title="Excluir Categoria"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {cat.description && (
                <p className="text-xs text-slate-400 mt-2 line-clamp-2">{cat.description}</p>
              )}

              {/* Stats Box */}
              <div className="grid grid-cols-2 gap-2 mt-4 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <div>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Users className="w-3 h-3 text-cyan-400" /> Duplas
                  </span>
                  <p className="text-sm font-bold text-slate-200 mt-0.5">
                    {categoryTeams.length} <span className="text-xs font-normal text-slate-500">{getMaxTeams(cat) === null ? '· sem limite' : `de ${getMaxTeams(cat)}`}</span>
                  </p>
                </div>

                <div>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <DollarSign className="w-3 h-3 text-emerald-400" /> Inscrição / Atleta
                  </span>
                  <p className="text-sm font-bold text-emerald-400 mt-0.5">
                    R$ {cat.entryFee} <span className="text-[10px] text-slate-400 font-normal">/ atleta</span>
                  </p>
                  <p className="text-[10px] text-slate-400 font-medium">
                    Dupla: R$ {(Number(cat.entryFee) || 0) * 2}
                    {cat.secondCategoryFee ? (
                      <span className="text-amber-400 ml-1.5 font-semibold">• 2ª Cat: R$ {cat.secondCategoryFee}</span>
                    ) : null}
                  </p>
                  {hasOwnFee(cat, general) && <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 text-[10px] font-bold">Valor próprio</span>}
                </div>

                <div>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-amber-400" /> Pagos
                  </span>
                  <p className="text-xs font-semibold text-slate-300 mt-0.5">
                    {paidTeams.length} confirmados
                  </p>
                </div>

                <div>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Award className="w-3 h-3 text-purple-400" /> Pontuação
                  </span>
                  <p className="text-xs font-semibold text-slate-300 mt-0.5">
                    {cat.pointsToWin} pts {cat.twoPointDifference ? '(+2)' : ''}
                  </p>
                </div>
              </div>

              {/* Quick Select Button */}
              <button
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`w-full mt-4 py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                  isSelected
                    ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                {isSelected ? '✓ Categoria Selecionada' : 'Selecionar Categoria'}
              </button>
            </div>
          );
        })}
      </div>
      )}

      {/* Modal Create / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div role="dialog" aria-modal="true" className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
            <h3 className="text-xl font-bold font-display text-white">
              {editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
            </h3>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Nome da Categoria *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Categoria C (Bronze) ou Misto"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              {general && (
                <label className="flex items-start gap-2 p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-purple-500"
                    checked={!formData.customFee}
                    onChange={(e) => setFormData({ ...formData, customFee: !e.target.checked, ...(e.target.checked && { entryFee: general.entryFee, secondCategoryFee: general.secondCategoryFee ?? '' }) })}
                  />
                  <span>
                    Usar o valor geral do torneio (R$ {general.entryFee} por atleta{general.secondCategoryFee !== null && `, 2ª categoria R$ ${general.secondCategoryFee}`})
                    <span className="block text-[11px] text-slate-400 mt-0.5">Desmarque para dar um valor só desta categoria.</span>
                  </span>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Sigla / Código</label>
                  <input
                    type="text"
                    placeholder="Ex: CAT-C"
                    value={formData.shortName}
                    onChange={(e) => setFormData({ ...formData, shortName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                    <span>Inscrição / Atleta (R$) *</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    disabled={Boolean(general) && !formData.customFee}
                    value={formData.entryFee}
                    onChange={(e) => setFormData({ ...formData, entryFee: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-emerald-400 font-bold focus:outline-none focus:border-purple-500 disabled:opacity-60"
                  />
                  <span className="text-[10px] text-slate-500 block mt-0.5">
                    Dupla: R$ {(Number(formData.entryFee) || 0) * 2}
                  </span>
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                    <span>2ª Categoria (R$)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Opcional"
                    disabled={Boolean(general) && !formData.customFee}
                    value={formData.secondCategoryFee ?? ''}
                    onChange={(e) => setFormData({ ...formData, secondCategoryFee: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-amber-400 font-bold focus:outline-none focus:border-purple-500 disabled:opacity-60"
                  />
                  <span className="text-[10px] text-slate-500 block mt-0.5">
                    Desconto 2ª inscrição
                  </span>
                </div>
              </div>

              {repriced.count > 0 && (
                <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={applyToPending} onChange={(e) => setApplyToPending(e.target.checked)} />
                  <span>
                    Aplicar o novo valor {repriced.count === 1 ? 'ao atleta já inscrito que ainda não pagou' : `aos ${repriced.count} atletas já inscritos que ainda não pagaram`}.
                    <span className="block text-[11px] text-amber-200/80 mt-0.5">Quem já pagou e os valores combinados à parte não mudam.</span>
                  </span>
                </label>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Descrição / Requisitos</label>
                <input
                  type="text"
                  placeholder="Ex: Aberto para atletas amadores e iniciantes"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cat-max-teams" className="block text-xs font-semibold text-slate-300 mb-1">Duplas permitidas *</label>
                  <input
                    id="cat-max-teams"
                    type="number"
                    min="2"
                    max="256"
                    step="1"
                    required={!formData.unlimited}
                    disabled={formData.unlimited}
                    value={formData.unlimited ? '' : formData.maxTeams}
                    placeholder={formData.unlimited ? 'Sem limite' : ''}
                    onChange={(e) => setFormData({ ...formData, maxTeams: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-bold focus:outline-none focus:border-purple-500 disabled:opacity-60"
                  />
                  <label className="flex items-center gap-1.5 mt-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.unlimited}
                      onChange={(e) => setFormData({ ...formData, unlimited: e.target.checked })}
                    />
                    Sem limite
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Pontos do Set</label>
                  <select
                    value={formData.pointsToWin}
                    onChange={(e) => setFormData({ ...formData, pointsToWin: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value={18}>18 Pontos (Padrão)</option>
                    <option value={21}>21 Pontos (Oficial)</option>
                    <option value={15}>15 Pontos (Rápido)</option>
                    <option value={25}>25 Pontos</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.twoPointDifference}
                  onChange={(e) => setFormData({ ...formData, twoPointDifference: e.target.checked })}
                />
                Vencer o set com 2 pontos de diferença
              </label>

              {!unlimited && enrolledCount > 0 && enrolledCount >= Number(formData.maxTeams) && formData.maxTeams !== '' && (
                <p role="status" className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200">
                  Esta categoria já tem {enrolledCount} {enrolledCount === 1 ? 'dupla' : 'duplas'}. Com este limite, a inscrição pelo site fica fechada. Nenhuma dupla é removida.
                </p>
              )}

              {/* Color Picker */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Cor da Categoria
                  </label>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <span>Personalizada:</span>
                    <input
                      type="color"
                      value={formData.color || '#F59E0B'}
                      onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer border border-slate-700 bg-transparent"
                      title="Escolher qualquer cor personalizada"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  {colors.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setFormData({ ...formData, color: c.value })}
                      className={`w-6 h-6 rounded-full border-2 transition-all relative ${
                        formData.color?.toLowerCase() === c.value.toLowerCase()
                          ? 'scale-125 border-white shadow-lg shadow-white/30 z-10 ring-2 ring-purple-500/50'
                          : 'border-transparent opacity-75 hover:opacity-100 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.value }}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-sm font-bold text-white bg-purple-600 hover:bg-purple-500 shadow-lg shadow-purple-600/30"
                >
                  {editingCategory ? 'Salvar Alterações' : 'Cadastrar Categoria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
