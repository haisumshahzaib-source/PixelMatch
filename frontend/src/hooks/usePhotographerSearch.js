// ============================================================
// PixelMatch - usePhotographerSearch Hook (FR-4)
// Encapsulates search state, filters, and pagination.
// ============================================================

import { useState, useEffect, useCallback } from "react";
import {
  searchPhotographers,
  getSearchFilterOptions,
} from "@/services/photographer-search.service";

const DEFAULT_FILTERS = {
  location:      "",
  category:      "",
  minPrice:      "",
  maxPrice:      "",
  minRating:     "",
  availableDate: "",
  page:          1,
  limit:         9,
  sortBy:        "rating",
};

export function usePhotographerSearch() {
  const [results, setResults]         = useState([]);
  const [filters, setFilters]         = useState(DEFAULT_FILTERS);
  const [filterOptions, setFilterOptions] = useState(null);
  const [totalCount, setTotalCount]   = useState(0);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState(null);

  const fetchResults = useCallback(async (activeFilters) => {
    setLoading(true);
    setError(null);
    try {
      const response = await searchPhotographers(activeFilters);
      setResults(response.data.photographers || []);
      setTotalCount(response.data.total || 0);
    } catch (err) {
      setError("Failed to load photographers. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFilterOptions = useCallback(async () => {
    try {
      const response = await getSearchFilterOptions();
      setFilterOptions(response.data);
    } catch {
      // Non-critical — filters still work without dynamic options
    }
  }, []);

  useEffect(() => {
    loadFilterOptions();
  }, [loadFilterOptions]);

  useEffect(() => {
    fetchResults(filters);
  }, [filters, fetchResults]);

  const applyFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
  }, []);

  const applyFilters = useCallback((newFilters) => {
    setFilters((prev) => ({ ...prev, ...newFilters, page: 1 }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
  }, []);

  const goToPage = useCallback((page) => {
    setFilters((prev) => ({ ...prev, page }));
  }, []);

  return {
    results,
    filters,
    filterOptions,
    totalCount,
    loading,
    error,
    applyFilter,
    applyFilters,
    resetFilters,
    goToPage,
  };
}
