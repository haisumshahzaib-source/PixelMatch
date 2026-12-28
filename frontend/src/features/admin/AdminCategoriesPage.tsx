/**
 * PixelMatch — AdminCategoriesPage (FR-16 / TASK-028)
 * Admin panel for creating, editing, and managing photography categories.
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { useToast } from '@/context/AppToastContext';
import {
  getAdminCategories,
  createAdminCategory,
  updateAdminCategory,
  deleteAdminCategory,
  CategoryItem,
  ADMIN_LIVE_QUERY,
} from '@/api/admin.api';

const POPULAR_ICONS = [
  '📸', '💍', '🎂', '👶', '🏢', '🌿', '👗', '🍽️', '✈️', '🎨', '🐾', '⚽', '🚗', '🎬', '🌟',
];

const AdminCategoriesPage: React.FC = () => {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('📸');
  const [isActive, setIsActive] = useState(true);

  const { data: categories = [], isLoading, isError } = useQuery({
    queryKey: ['adminCategories'],
    ...ADMIN_LIVE_QUERY,
    queryFn: getAdminCategories,
  });

  const createMutation = useMutation({
    mutationFn: createAdminCategory,
    onSuccess: () => {
      showToast('Category created successfully.', 'success');
      queryClient.invalidateQueries({ queryKey: ['adminCategories'] });
      closeForm();
    },
    onError: (err: any) => {
      showToast(err.response?.data?.message || err.message || 'Failed to create category.', 'error');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<CategoryItem> }) =>
      updateAdminCategory(id, payload),
    onSuccess: () => {
      showToast('Category updated successfully.', 'success');
      queryClient.invalidateQueries({ queryKey: ['adminCategories'] });
      closeForm();
    },
    onError: (err: any) => {
      showToast(err.response?.data?.message || err.message || 'Failed to update category.', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAdminCategory,
    onSuccess: () => {
      showToast('Category deleted successfully.', 'success');
      queryClient.invalidateQueries({ queryKey: ['adminCategories'] });
      setDeletingId(null);
    },
    onError: (err: any) => {
      showToast(err.response?.data?.message || err.message || 'Failed to delete category.', 'error');
    },
  });

  const openCreate = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setIcon('📸');
    setIsActive(true);
    setIsCreateOpen(true);
  };

  const openEdit = (cat: CategoryItem) => {
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setIcon(cat.icon || '📸');
    setIsActive(cat.isActive ?? true);
    setIsCreateOpen(true);
  };

  const closeForm = () => {
    setIsCreateOpen(false);
    setEditingCategory(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Category name is required.', 'error');
      return;
    }

    if (editingCategory) {
      updateMutation.mutate({
        id: editingCategory._id,
        payload: { name: name.trim(), description: description.trim(), icon, isActive },
      });
    } else {
      createMutation.mutate({
        name: name.trim(),
        description: description.trim(),
        icon,
      });
    }
  };

  const filteredCategories = categories.filter((cat) => {
    const matchesSearch =
      cat.name.toLowerCase().includes(search.toLowerCase()) ||
      (cat.description && cat.description.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus =
      filterActive === 'ALL'
        ? true
        : filterActive === 'ACTIVE'
        ? cat.isActive !== false
        : cat.isActive === false;
    return matchesSearch && matchesStatus;
  });

  const activeCount = categories.filter((c) => c.isActive !== false).length;
  const inactiveCount = categories.length - activeCount;

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-violet-500/10 text-violet-400 flex items-center justify-center font-bold text-lg">
                🏷️
              </span>
              Category Management
            </h1>
            <p className="text-text-secondary mt-1 text-sm">
              Define and curate photography service categories shown to clients during discovery and booking.
            </p>
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent-blue text-white font-medium hover:bg-accent-blue/90 transition-colors shadow-lg shadow-accent-blue/20"
          >
            <span>+</span> Add Category
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Total Categories</p>
            <p className="text-2xl font-bold text-text-primary mt-1">{categories.length}</p>
          </div>
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Active Categories</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1">{activeCount}</p>
          </div>
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Inactive / Hidden</p>
            <p className="text-2xl font-bold text-amber-400 mt-1">{inactiveCount}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Search categories by name or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-bg-surface border border-border-subtle rounded-xl px-4 py-2.5 text-sm text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:border-accent-blue transition-colors"
            />
          </div>
          <div className="flex rounded-xl bg-bg-surface border border-border-subtle p-1">
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilterActive(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  filterActive === tab
                    ? 'bg-accent-blue text-white'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Inactive'}
              </button>
            ))}
          </div>
        </div>

        {/* Table / Grid */}
        {isLoading ? (
          <div className="py-16 text-center text-text-secondary text-sm">Loading categories...</div>
        ) : isError ? (
          <div className="py-16 text-center text-rose-400 text-sm">Failed to load categories.</div>
        ) : filteredCategories.length === 0 ? (
          <div className="py-16 text-center bg-bg-surface border border-border-subtle rounded-2xl">
            <p className="text-3xl mb-2">🏷️</p>
            <p className="font-semibold text-text-primary">No categories found</p>
            <p className="text-text-secondary text-sm mt-1">
              {search ? 'Try adjusting your search criteria.' : 'Click "Add Category" to create your first one.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCategories.map((cat) => (
              <div
                key={cat._id}
                className="bg-bg-surface border border-border-subtle rounded-2xl p-5 hover:border-border-muted transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-bg-base border border-border-subtle flex items-center justify-center text-xl">
                        {cat.icon || '📸'}
                      </span>
                      <div>
                        <h3 className="font-bold text-text-primary text-base">{cat.name}</h3>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase ${
                            cat.isActive !== false
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-zinc-500/10 text-zinc-400'
                          }`}
                        >
                          {cat.isActive !== false ? 'Active' : 'Hidden'}
                        </span>
                      </div>
                    </div>
                  </div>
                  {cat.description ? (
                    <p className="text-text-secondary text-sm line-clamp-2 mt-2">{cat.description}</p>
                  ) : (
                    <p className="text-text-secondary/50 text-xs italic mt-2">No description provided</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-border-subtle">
                  <button
                    onClick={() =>
                      updateMutation.mutate({
                        id: cat._id,
                        payload: { isActive: cat.isActive === false ? true : false },
                      })
                    }
                    className="px-2.5 py-1 text-xs rounded-lg border border-border-subtle text-text-secondary hover:text-text-primary hover:border-border-muted transition-colors"
                  >
                    {cat.isActive === false ? 'Enable' : 'Disable'}
                  </button>
                  <button
                    onClick={() => openEdit(cat)}
                    className="px-2.5 py-1 text-xs rounded-lg bg-accent-blue/10 text-accent-blue hover:bg-accent-blue/20 transition-colors font-medium"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => setDeletingId(cat._id)}
                    className="px-2.5 py-1 text-xs rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-colors font-medium"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create / Edit Modal */}
        <AnimatePresence>
          {isCreateOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-bg-surface border border-border-subtle rounded-2xl w-full max-w-md p-6 shadow-2xl"
              >
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg font-bold text-text-primary">
                    {editingCategory ? 'Edit Category' : 'Create Category'}
                  </h2>
                  <button
                    onClick={closeForm}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-bg-base transition-colors"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                      Category Icon
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {POPULAR_ICONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setIcon(emoji)}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg transition-transform ${
                            icon === emoji
                              ? 'bg-accent-blue text-white scale-110 shadow-md shadow-accent-blue/30'
                              : 'bg-bg-base border border-border-subtle hover:border-border-muted'
                          }`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                      Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Wedding & Reception"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-bg-base border border-border-subtle rounded-xl px-4 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-blue transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Brief summary of this photography category..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full bg-bg-base border border-border-subtle rounded-xl px-4 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue transition-colors resize-none"
                    />
                  </div>

                  {editingCategory && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        id="cat-active"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="rounded border-border-subtle text-accent-blue focus:ring-0"
                      />
                      <label htmlFor="cat-active" className="text-sm text-text-primary">
                        Visible to users in search filters
                      </label>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={closeForm}
                      className="px-4 py-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={createMutation.isPending || updateMutation.isPending}
                      className="px-5 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/90 transition-colors disabled:opacity-50"
                    >
                      {editingCategory ? 'Save Changes' : 'Create Category'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Delete Confirmation Modal */}
        <AnimatePresence>
          {deletingId && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-bg-surface border border-border-subtle rounded-2xl w-full max-w-sm p-6 shadow-2xl text-center"
              >
                <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 mx-auto flex items-center justify-center text-xl mb-4">
                  ⚠️
                </div>
                <h3 className="text-base font-bold text-text-primary">Delete Category</h3>
                <p className="text-text-secondary text-sm mt-2">
                  Are you sure you want to delete this category? Photographers using it may need to re-categorize their profiles.
                </p>
                <div className="flex items-center justify-center gap-3 mt-6">
                  <button
                    onClick={() => setDeletingId(null)}
                    className="px-4 py-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => deleteMutation.mutate(deletingId)}
                    disabled={deleteMutation.isPending}
                    className="px-5 py-2 rounded-xl bg-rose-500 text-white text-sm font-medium hover:bg-rose-600 transition-colors disabled:opacity-50"
                  >
                    {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </AppShell>
  );
};

export default AdminCategoriesPage;
