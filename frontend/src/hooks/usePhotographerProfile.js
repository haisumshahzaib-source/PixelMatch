// ============================================================
// PixelMatch - usePhotographerProfile Hook (FR-2)
// ============================================================

import { useState, useEffect, useCallback } from "react";
import {
  getMyPhotographerProfile,
  savePhotographerProfile,
  uploadPortfolioImages,
  deletePortfolioImage,
  getPublicPhotographerProfile,
} from "@/services/photographer-profile.service";

export function usePhotographerProfile({ publicId = null } = {}) {
  const [profile, setProfile]         = useState(null);
  const [loading, setLoading]         = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [error, setError]             = useState(null);
  const [success, setSuccess]         = useState(null);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = publicId
        ? await getPublicPhotographerProfile(publicId)
        : await getMyPhotographerProfile();
      setProfile(response.data);
    } catch {
      setError("Failed to load photographer profile.");
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const updateProfile = useCallback(async (payload) => {
    setSaveLoading(true);
    setError(null);
    try {
      const response = await savePhotographerProfile(payload);
      setProfile(response.data);
      setSuccess("Profile updated successfully.");
      return { success: true };
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update profile.");
      return { success: false };
    } finally {
      setSaveLoading(false);
    }
  }, []);

  const addPortfolioImages = useCallback(async (formData) => {
    setSaveLoading(true);
    try {
      await uploadPortfolioImages(formData);
      setSuccess("Portfolio images uploaded.");
      fetchProfile();
    } catch {
      setError("Failed to upload portfolio images.");
    } finally {
      setSaveLoading(false);
    }
  }, [fetchProfile]);

  const removePortfolioImage = useCallback(async (imageId) => {
    try {
      await deletePortfolioImage(imageId);
      setProfile((prev) => ({
        ...prev,
        portfolio: prev.portfolio.filter((img) => img._id !== imageId),
      }));
    } catch {
      setError("Failed to delete portfolio image.");
    }
  }, []);

  return {
    profile,
    loading,
    saveLoading,
    error,
    success,
    updateProfile,
    addPortfolioImages,
    removePortfolioImage,
  };
}
