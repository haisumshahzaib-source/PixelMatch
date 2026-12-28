/**
 * EditProfilePage — Photographer Profile Manager (FR-2, FR-3)
 *
 * Full CRUD for everything on a photographer profile, on one page:
 *   #avatar     profile photo
 *   #details    name, bio, specialties, city, experience, price, phone, website
 *   #packages   service packages (create / edit / delete)
 *   #equipment  gear list with category dropdown + photo, live preview (create / edit / delete)
 *   #portfolio  portfolio photos (add / delete)
 *
 * The setup checklist at the top comes from the backend and links to these
 * anchors; it is also what the chat guide sends photographers to.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import AppShell from '@/components/layout/AppShell';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import apiClient from '@/api/axiosClient';
import { useToast } from '@/context/AppToastContext';
import { getStoredUser } from '@/utils/user.utils';
import {
  addPortfolioItem,
  createEquipment,
  createPackage,
  deleteEquipment,
  deletePackage,
  deletePortfolioItem,
  getEquipmentCategories,
  getMyCompleteness,
  getMyPhotographerProfile,
  getPhotoCategories,
  updateEquipment,
  updatePackage,
  updatePhotographerProfile,
  type EquipmentItem,
  type PackageItem,
  type PhotographerProfileData,
  type ProfileCompleteness,
} from '@/api/photographer.api';
import { ProgressRing, SetupStepList } from '@/components/profile/ProfileSetupGuide';

const MIN_BIO = 30; // mirrors backend utils/profileCompleteness.js
const MAX_IMAGE_MB = 10;

const errMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
  (err as Error)?.message ||
  fallback;

const Section: React.FC<{ id: string; title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }> = ({
  id, title, subtitle, action, children,
}) => (
  <section id={id} className="scroll-mt-24 bg-bg-surface border border-border-subtle rounded-2xl p-6 md:p-8">
    <div className="flex items-start justify-between gap-4 mb-5">
      <div>
        <h2 className="text-h2 text-text-primary">{title}</h2>
        {subtitle && <p className="text-body-sm text-text-secondary mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

const fieldClass =
  'w-full bg-bg-input border border-border-subtle rounded-xl px-4 py-3 text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-violet';

// ─────────────────────────────────────────────────────────────────────────────

export const EditProfilePage: React.FC = () => {
  const { showToast } = useToast();
  const location = useLocation();

  const [profile, setProfile] = useState<PhotographerProfileData | null>(null);
  const [completeness, setCompleteness] = useState<ProfileCompleteness | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const applyCompleteness = (c?: ProfileCompleteness) => {
    if (!c) return;
    if (completeness && !completeness.isComplete && c.isComplete) {
      showToast("Profile complete! You're ready to message clients.", 'success');
    }
    setCompleteness(c);
  };

  const reload = async () => {
    try {
      const [p, c] = await Promise.all([getMyPhotographerProfile(), getMyCompleteness()]);
      setProfile(p);
      setCompleteness(c);
      setLoadError(null);
    } catch (err) {
      setLoadError(errMessage(err, 'Could not load your photographer profile.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, []);

  // Scroll to the anchor the guide linked to, once content exists.
  useEffect(() => {
    if (loading || !location.hash) return;
    const el = document.getElementById(location.hash.slice(1));
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, location.hash]);

  if (loading) {
    return (
      <AppShell>
        <div className="max-w-3xl mx-auto py-16 text-center text-text-secondary">Loading your profile…</div>
      </AppShell>
    );
  }

  if (loadError || !profile) {
    return (
      <AppShell>
        <div className="max-w-3xl mx-auto py-16 px-4 text-center">
          <p className="text-danger font-semibold">{loadError || 'Profile not found.'}</p>
          <p className="text-body-sm text-text-secondary mt-2">
            Switch to Photographer mode from your profile menu first, then come back here.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto py-6 px-4 flex flex-col gap-6">
        <div>
          <h1 className="text-h1 font-bold text-text-primary">Edit Photographer Profile</h1>
          <p className="text-body-sm text-text-secondary mt-1">
            Everything clients see on your profile, in one place.
          </p>
        </div>

        {completeness && !completeness.isComplete && (
          <section className="rounded-2xl border border-accent-violet/40 bg-gradient-to-br from-accent-violet/15 to-pink-600/5 p-6">
            <div className="flex items-center gap-4 mb-4">
              <ProgressRing percent={completeness.percent} />
              <div>
                <h2 className="text-h2 text-text-primary">Finish setting up your profile</h2>
                <p className="text-body-sm text-text-secondary">
                  {completeness.completed} of {completeness.total} done. Complete every step to start messaging clients.
                </p>
              </div>
            </div>
            <SetupStepList completeness={completeness} />
          </section>
        )}
        {completeness?.isComplete && (
          <div className="rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-body-sm font-semibold text-success">
            ✓ Your profile is complete. Clients can find and message you.
          </div>
        )}

        <AvatarSection profile={profile} onChanged={reload} />
        <DetailsSection profile={profile} onSaved={(p, c) => { setProfile(p); applyCompleteness(c); }} />
        <PackagesSection
          packages={profile.packages || []}
          onChanged={(pkgs, c) => { setProfile({ ...profile, packages: pkgs }); applyCompleteness(c); }}
        />
        <EquipmentSection
          equipment={profile.equipment || []}
          onChanged={(eq, c) => { setProfile({ ...profile, equipment: eq }); applyCompleteness(c); }}
        />
        <PortfolioSection profile={profile} onChanged={reload} />
      </div>
    </AppShell>
  );
};

// ─── Avatar ──────────────────────────────────────────────────────────────────

const AvatarSection: React.FC<{ profile: PhotographerProfileData; onChanged: () => void }> = ({ profile, onChanged }) => {
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const avatar = profile.user?.avatar;

  const syncStoredAvatar = (url: string | null) => {
    const stored = getStoredUser() || {};
    localStorage.setItem('pm_user_profile', JSON.stringify({ ...stored, avatar: url }));
  };

  const upload = async (file: File) => {
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) return showToast(`Image must be under ${MAX_IMAGE_MB}MB.`, 'error');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const { data } = await apiClient.post('/users/avatar', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60_000,
      });
      syncStoredAvatar(data.data?.avatar ?? null);
      showToast('Profile photo updated', 'success');
      onChanged();
    } catch (err) {
      showToast(errMessage(err, 'Upload failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await apiClient.delete('/users/avatar');
      syncStoredAvatar(null);
      showToast('Profile photo removed', 'success');
      onChanged();
    } catch (err) {
      showToast(errMessage(err, 'Could not remove photo'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="avatar" title="Profile photo" subtitle="A clear headshot builds trust with clients.">
      <div className="flex items-center gap-5">
        <div className="h-20 w-20 rounded-full overflow-hidden bg-bg-surface-2 flex items-center justify-center text-h2 text-text-muted">
          {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : (profile.user?.fullName || '?').charAt(0)}
        </div>
        <div className="flex gap-3">
          <Button type="button" variant="primary-violet" size="sm" isLoading={busy} onClick={() => inputRef.current?.click()}>
            {avatar ? 'Change photo' : 'Upload photo'}
          </Button>
          {avatar && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={remove}>Remove</Button>
          )}
        </div>
        <input
          ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }}
        />
      </div>
    </Section>
  );
};

// ─── Details ─────────────────────────────────────────────────────────────────

const DetailsSection: React.FC<{
  profile: PhotographerProfileData;
  onSaved: (p: PhotographerProfileData, c?: ProfileCompleteness) => void;
}> = ({ profile, onSaved }) => {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [form, setForm] = useState({
    fullName: profile.user?.fullName || '',
    bio: profile.bio || '',
    city: profile.location?.city || '',
    experience: profile.experience ? String(profile.experience) : '',
    basePrice: profile.basePrice ? String(profile.basePrice) : '',
    phone: profile.phone || '',
    website: profile.socialLinks?.website || '',
    categories: profile.categories || [],
  });

  useEffect(() => {
    getPhotoCategories()
      .then((cats) => setAllCategories(Array.from(new Set([...cats, ...(profile.categories || [])]))))
      .catch(() => setAllCategories(['Wedding', 'Fashion', 'Corporate', 'Product', 'Landscape', 'Portrait']));
  }, []);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const toggleCategory = (cat: string) =>
    setForm((f) => ({
      ...f,
      categories: f.categories.includes(cat) ? f.categories.filter((c) => c !== cat) : [...f.categories, cat],
    }));

  const bioLen = form.bio.trim().length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) return showToast('Name cannot be empty.', 'error');
    setSaving(true);
    try {
      await apiClient.put('/users/profile', { fullName: form.fullName.trim() });
      const { profile: updated, completeness } = await updatePhotographerProfile({
        bio: form.bio.trim(),
        categories: form.categories,
        location: { city: form.city.trim(), country: profile.location?.country || 'Pakistan' },
        experience: Number(form.experience) || 0,
        basePrice: Number(form.basePrice) || 0,
        phone: form.phone.trim(),
        socialLinks: { website: form.website.trim() },
      });
      const stored = getStoredUser() || {};
      localStorage.setItem('pm_user_profile', JSON.stringify({ ...stored, fullName: form.fullName.trim() }));
      onSaved({ ...updated, user: { ...profile.user, ...(updated.user || {}), fullName: form.fullName.trim() } }, completeness);
      showToast('Profile saved', 'success');
    } catch (err) {
      showToast(errMessage(err, 'Could not save profile'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section id="details" title="Profile details" subtitle="Your bio, specialties and where you work.">
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Input label="Full name" value={form.fullName} onChange={set('fullName')} />
        <div>
          <label className="text-body-sm font-semibold text-text-primary mb-2 block">Bio</label>
          <textarea rows={4} value={form.bio} onChange={set('bio')} className={fieldClass}
            placeholder="What do you shoot, and what is your style?" />
          <p className={`text-caption mt-1 ${bioLen >= MIN_BIO ? 'text-success' : 'text-text-muted'}`}>
            {bioLen >= MIN_BIO ? 'Looks good' : `${MIN_BIO - bioLen} more characters to complete this step`}
          </p>
        </div>
        <div>
          <label className="text-body-sm font-semibold text-text-primary mb-2 block">Specialties</label>
          <div className="flex flex-wrap gap-2">
            {allCategories.map((cat) => {
              const on = form.categories.includes(cat);
              return (
                <button key={cat} type="button" onClick={() => toggleCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-body-sm border transition-colors ${
                    on ? 'bg-accent-violet border-accent-violet text-white' : 'border-border-medium text-text-secondary hover:text-text-primary'
                  }`}>
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="City" value={form.city} onChange={set('city')} placeholder="e.g. Lahore" />
          <Input label="Phone" value={form.phone} onChange={set('phone')} />
          <Input label="Experience (years)" type="number" min={0} value={form.experience} onChange={set('experience')} />
          <Input label="Starting price (PKR)" type="number" min={0} value={form.basePrice} onChange={set('basePrice')} />
        </div>
        <Input label="Website" type="url" value={form.website} onChange={set('website')} placeholder="https://" />
        <div className="pt-2">
          <Button type="submit" variant="primary-violet" isLoading={saving}>Save details</Button>
        </div>
      </form>
    </Section>
  );
};

// ─── Packages ────────────────────────────────────────────────────────────────

const emptyPackage = { title: '', price: '', durationHours: '', description: '' };

const PackagesSection: React.FC<{
  packages: PackageItem[];
  onChanged: (pkgs: PackageItem[], c?: ProfileCompleteness) => void;
}> = ({ packages, onChanged }) => {
  const { showToast } = useToast();
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState(emptyPackage);
  const [saving, setSaving] = useState(false);

  const startNew = () => { setForm(emptyPackage); setEditingId('new'); };
  const startEdit = (p: PackageItem) => {
    setForm({
      title: p.title, price: String(p.price ?? ''), durationHours: p.durationHours ? String(p.durationHours) : '',
      description: p.description || '',
    });
    setEditingId(p._id);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || form.price === '') return showToast('Add a title and a price.', 'error');
    setSaving(true);
    const input = {
      title: form.title.trim(),
      price: Number(form.price),
      description: form.description.trim(),
      ...(form.durationHours ? { durationHours: Number(form.durationHours) } : {}),
    };
    try {
      const res = editingId === 'new' ? await createPackage(input) : await updatePackage(editingId as string, input);
      onChanged(res.data, res.completeness);
      setEditingId(null);
      showToast(editingId === 'new' ? 'Package added' : 'Package updated', 'success');
    } catch (err) {
      showToast(errMessage(err, 'Could not save package'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: PackageItem) => {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      const res = await deletePackage(p._id);
      onChanged(res.data, res.completeness);
      showToast('Package deleted', 'success');
    } catch (err) {
      showToast(errMessage(err, 'Delete failed'), 'error');
    }
  };

  const formEl = (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-xl border border-accent-violet/40 bg-bg-surface-2 p-4">
      <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Full Wedding Day" />
      <div className="grid grid-cols-2 gap-4">
        <Input label="Price (PKR)" type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <Input label="Duration (hours)" type="number" min={0} value={form.durationHours} onChange={(e) => setForm({ ...form, durationHours: e.target.value })} />
      </div>
      <textarea rows={3} className={fieldClass} placeholder="What's included" value={form.description}
        onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <div className="flex gap-3">
        <Button type="submit" variant="primary-violet" size="sm" isLoading={saving}>Save package</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
      </div>
    </form>
  );

  return (
    <Section id="packages" title="Packages & rates" subtitle="What clients can book, and for how much."
      action={editingId === null && <Button type="button" variant="ghost" size="sm" onClick={startNew}>+ Add package</Button>}>
      <div className="flex flex-col gap-3">
        {editingId === 'new' && formEl}
        {packages.length === 0 && editingId === null && (
          <p className="text-body-sm text-text-muted">No packages yet. Add one so clients know what to book.</p>
        )}
        {packages.map((p) =>
          editingId === p._id ? <React.Fragment key={p._id}>{formEl}</React.Fragment> : (
            <div key={p._id} className="flex items-start justify-between gap-4 rounded-xl border border-border-subtle bg-bg-surface-2 p-4">
              <div>
                <p className="text-body font-semibold text-text-primary">{p.title}</p>
                <p className="text-body-sm text-accent-violet-mid font-semibold">
                  PKR {Number(p.price || 0).toLocaleString()}{p.durationHours ? ` · ${p.durationHours}h` : ''}
                </p>
                {p.description && <p className="text-body-sm text-text-secondary mt-1">{p.description}</p>}
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" className="text-body-sm text-text-secondary hover:text-text-primary" onClick={() => startEdit(p)}>Edit</button>
                <button type="button" className="text-body-sm text-danger hover:opacity-80" onClick={() => remove(p)}>Delete</button>
              </div>
            </div>
          ))}
      </div>
    </Section>
  );
};

// ─── Equipment ───────────────────────────────────────────────────────────────

const FALLBACK_EQUIPMENT_CATEGORIES = [
  'Camera Body', 'Lens', 'Lighting', 'Drone', 'Gimbal & Stabilizer',
  'Tripod & Support', 'Audio', 'Video', 'Storage & Accessories', 'Other',
];

const emptyGear = { name: '', category: '', brand: '', specs: '', notes: '' };

const EquipmentSection: React.FC<{
  equipment: EquipmentItem[];
  onChanged: (eq: EquipmentItem[], c?: ProfileCompleteness) => void;
}> = ({ equipment, onChanged }) => {
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [categories, setCategories] = useState<string[]>(FALLBACK_EQUIPMENT_CATEGORIES);
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState(emptyGear);
  const [file, setFile] = useState<File | null>(null);
  const [existingImage, setExistingImage] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  useEffect(() => {
    getEquipmentCategories().then((c) => c.length && setCategories(c)).catch(() => {});
  }, []);

  // Live preview of the picked file
  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (filePreview) URL.revokeObjectURL(filePreview); }, [filePreview]);
  const previewSrc = filePreview || (!removeImage ? existingImage : null);

  const open = (item?: EquipmentItem) => {
    setForm(item ? {
      name: item.name, category: item.category, brand: item.brand || '',
      specs: (item.specs || []).join(', '), notes: item.notes || '',
    } : emptyGear);
    setExistingImage(item?.image?.url || null);
    setFile(null);
    setRemoveImage(false);
    setEditingId(item ? item._id : 'new');
  };

  const pickFile = (f?: File) => {
    if (!f) return;
    if (f.size > MAX_IMAGE_MB * 1024 * 1024) return showToast(`Image must be under ${MAX_IMAGE_MB}MB.`, 'error');
    setFile(f);
    setRemoveImage(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.category) return showToast('Pick a category.', 'error');
    if (!form.name.trim()) return showToast('Give your equipment a name.', 'error');
    setSaving(true);
    const fd = new FormData();
    fd.append('name', form.name.trim());
    fd.append('category', form.category);
    fd.append('brand', form.brand.trim());
    fd.append('specs', form.specs.trim());
    fd.append('notes', form.notes.trim());
    if (file) fd.append('image', file);
    else if (removeImage) fd.append('removeImage', 'true');
    try {
      const res = editingId === 'new' ? await createEquipment(fd) : await updateEquipment(editingId as string, fd);
      onChanged(res.equipment, res.completeness);
      if (res.data?._id) {
        setHighlightId(res.data._id);
        setTimeout(() => setHighlightId(null), 3000);
      }
      showToast(editingId === 'new' ? 'Equipment added' : 'Equipment updated', 'success');
      setEditingId(null);
    } catch (err) {
      showToast(errMessage(err, 'Could not save equipment'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: EquipmentItem) => {
    if (!window.confirm(`Remove "${item.name}" from your gear list?`)) return;
    try {
      const res = await deleteEquipment(item._id);
      onChanged(res.equipment, res.completeness);
      showToast('Equipment removed', 'success');
    } catch (err) {
      showToast(errMessage(err, 'Delete failed'), 'error');
    }
  };

  return (
    <Section id="equipment" title="Gear & equipment" subtitle="The camera, lenses and lights you bring to a shoot."
      action={editingId === null && <Button type="button" variant="ghost" size="sm" onClick={() => open()}>+ Add equipment</Button>}>
      {editingId !== null && (
        <form onSubmit={save} className="mb-5 flex flex-col gap-4 rounded-xl border border-accent-violet/40 bg-bg-surface-2 p-4">
          {/* Live preview: updates as you type and pick a photo */}
          <div
            className="relative h-48 rounded-xl overflow-hidden bg-bg-input border border-border-subtle cursor-pointer group"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); }}
          >
            {previewSrc ? (
              <img src={previewSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-text-muted">
                <span className="text-3xl">📷</span>
                <span className="text-body-sm mt-2">Click or drop a photo of your gear</span>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent px-4 pb-3 pt-8">
              <div className="min-w-0">
                <p className={`text-body font-bold truncate ${form.name.trim() ? 'text-white' : 'text-white/50'}`}>
                  {form.name.trim() || 'Equipment name'}
                </p>
                {form.brand.trim() && <p className="text-caption text-white/70">{form.brand.trim()}</p>}
              </div>
              {form.category && (
                <span className="shrink-0 rounded-full bg-accent-violet px-3 py-1 text-caption font-semibold text-white">{form.category}</span>
              )}
            </div>
            {previewSrc && (
              <button type="button"
                onClick={(e) => { e.stopPropagation(); setFile(null); if (existingImage) setRemoveImage(true); }}
                className="absolute top-2 right-2 rounded-full bg-black/60 px-3 py-1 text-caption text-white hover:bg-black/80">
                Remove photo
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
            onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />

          <div>
            <label className="text-body-sm font-semibold text-text-primary mb-2 block">Category</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={fieldClass}>
              <option value="" disabled>Select a category</option>
              {Array.from(new Set([...categories, ...(form.category ? [form.category] : [])])).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sony A7 IV" />
            <Input label="Brand (optional)" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Sony" />
          </div>
          <Input label="Specs, comma separated" value={form.specs} onChange={(e) => setForm({ ...form, specs: e.target.value })} placeholder="33MP, 4K60" />
          <textarea rows={2} className={fieldClass} placeholder="Notes (optional)" value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div className="flex gap-3">
            <Button type="submit" variant="primary-violet" size="sm" isLoading={saving}>
              {editingId === 'new' ? 'Save equipment' : 'Save changes'}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
          </div>
        </form>
      )}

      {equipment.length === 0 && editingId === null && (
        <p className="text-body-sm text-text-muted">No equipment yet. Add your camera to complete this step.</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {equipment.map((item) => (
          <div key={item._id}
            className={`flex gap-3 rounded-xl border p-3 transition-colors duration-500 ${
              item._id === highlightId ? 'border-accent-violet bg-accent-violet-glow' : 'border-border-subtle bg-bg-surface-2'
            }`}>
            <div className="h-16 w-16 shrink-0 rounded-lg overflow-hidden bg-bg-input flex items-center justify-center text-2xl">
              {item.image?.url ? <img src={item.image.url} alt="" className="h-full w-full object-cover" /> : '📷'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-body-sm font-semibold text-text-primary truncate">{item.name}</p>
              <p className="text-caption text-text-secondary">{[item.brand, item.category].filter(Boolean).join(' · ')}</p>
              {!!item.specs?.length && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {item.specs.map((s) => (
                    <span key={s} className="rounded bg-bg-input px-1.5 py-0.5 text-label text-text-secondary">{s}</span>
                  ))}
                </div>
              )}
              <div className="flex gap-3 mt-2">
                <button type="button" className="text-caption text-text-secondary hover:text-text-primary" onClick={() => open(item)}>Edit</button>
                <button type="button" className="text-caption text-danger hover:opacity-80" onClick={() => remove(item)}>Delete</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
};

// ─── Portfolio ───────────────────────────────────────────────────────────────

const PortfolioSection: React.FC<{ profile: PhotographerProfileData; onChanged: () => void }> = ({ profile, onChanged }) => {
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const add = async (f?: File) => {
    if (!f) return;
    if (f.size > MAX_IMAGE_MB * 1024 * 1024) return showToast(`Image must be under ${MAX_IMAGE_MB}MB.`, 'error');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('image', f);
      await addPortfolioItem(fd);
      showToast('Photo added to portfolio', 'success');
      onChanged();
    } catch (err) {
      showToast(errMessage(err, 'Upload failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id?: string) => {
    if (!id || !window.confirm('Delete this photo from your portfolio?')) return;
    try {
      await deletePortfolioItem(id);
      showToast('Photo deleted', 'success');
      onChanged();
    } catch (err) {
      showToast(errMessage(err, 'Delete failed'), 'error');
    }
  };

  return (
    <Section id="portfolio" title="Portfolio" subtitle="Show clients your best work."
      action={<Button type="button" variant="ghost" size="sm" isLoading={busy} onClick={() => inputRef.current?.click()}>+ Add photo</Button>}>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => { add(e.target.files?.[0]); e.target.value = ''; }} />
      {profile.portfolio.length === 0 ? (
        <p className="text-body-sm text-text-muted">No portfolio photos yet.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {profile.portfolio.map((item) => (
            <div key={item._id} className="relative aspect-square rounded-xl overflow-hidden group">
              <img src={item.url} alt={item.caption || ''} className="h-full w-full object-cover" />
              <button type="button" onClick={() => remove(item._id)}
                className="absolute top-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-caption text-white opacity-0 group-hover:opacity-100 transition-opacity">
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
};

export default EditProfilePage;
