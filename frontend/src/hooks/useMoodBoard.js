// PixelMatch - useMoodBoard Hook (FR-6)
import { useState, useEffect, useCallback } from 'react';
import { getMoodBoardByBooking, uploadMoodBoardImages, deleteMoodBoardImage } from '@/services/mood-board.service';

export function useMoodBoard(bookingId) {
  const [moodBoard, setMoodBoard] = useState(null);
  const [loading, setLoading]     = useState(false);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState(null);
  const [success, setSuccess]     = useState(null);

  const fetchMoodBoard = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    try {
      const response = await getMoodBoardByBooking(bookingId);
      setMoodBoard(response.data);
    } catch { setError('Failed to load mood board.'); }
    finally { setLoading(false); }
  }, [bookingId]);

  useEffect(() => { fetchMoodBoard(); }, [fetchMoodBoard]);

  const uploadImages = useCallback(async (formData) => {
    setSaving(true);
    try {
      await uploadMoodBoardImages(formData);
      setSuccess('Images uploaded.');
      fetchMoodBoard();
    } catch { setError('Failed to upload images.'); }
    finally { setSaving(false); }
  }, [fetchMoodBoard]);

  const removeImage = useCallback(async (moodBoardId, imageId) => {
    try {
      await deleteMoodBoardImage(moodBoardId, imageId);
      setMoodBoard(prev => ({ ...prev, images: prev.images.filter(img => img._id !== imageId) }));
    } catch { setError('Failed to remove image.'); }
  }, []);

  return { moodBoard, loading, saving, error, success, uploadImages, removeImage };
}
