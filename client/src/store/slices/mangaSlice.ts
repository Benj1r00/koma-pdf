import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  acknowledgeMangaUpdates,
  checkMangaUpdates,
  createGroup,
  deleteGroup,
  deleteManga,
  fetchGroups,
  fetchMangaDetails,
  fetchSavedMangas,
  parseMangaUrl,
  updateGroup,
  updateGroupRating,
  updateMangaRating,
} from "../../api/mangaApi.ts";
import type {
  GroupMutationResult,
  MangaGroup,
  MangaListItem,
  MangaRecord,
  MangaWithChapters,
  UpdateCheckResult,
} from "../../types/manga.ts";

interface MangaState {
  mangas: MangaListItem[];
  groups: MangaGroup[];
  currentManga: MangaWithChapters | null;
  isParsing: boolean;
  isLoadingList: boolean;
  isLoadingDetails: boolean;
  isCheckingUpdates: boolean;
  isMutatingGroup: boolean;
  deletingId: number | null;
  ratingMangaId: number | null;
  ratingGroupId: number | null;
  error: string | null;
}

const initialState: MangaState = {
  mangas: [],
  groups: [],
  currentManga: null,
  isParsing: false,
  isLoadingList: false,
  isLoadingDetails: false,
  isCheckingUpdates: false,
  isMutatingGroup: false,
  deletingId: null,
  ratingMangaId: null,
  ratingGroupId: null,
  error: null,
};

export const parseMangaThunk = createAsyncThunk<
  MangaWithChapters,
  string,
  { rejectValue: string }
>("manga/parse", async (url, { rejectWithValue }) => {
  try {
    return await parseMangaUrl(url);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Помилка парсингу");
  }
});

export const fetchMangasThunk = createAsyncThunk<
  MangaListItem[],
  void,
  { rejectValue: string }
>("manga/fetchAll", async (_, { rejectWithValue }) => {
  try {
    return await fetchSavedMangas();
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося завантажити список");
  }
});

export const fetchGroupsThunk = createAsyncThunk<
  MangaGroup[],
  void,
  { rejectValue: string }
>("manga/fetchGroups", async (_, { rejectWithValue }) => {
  try {
    return await fetchGroups();
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося завантажити групи");
  }
});

export const fetchMangaDetailsThunk = createAsyncThunk<
  MangaWithChapters,
  number,
  { rejectValue: string }
>("manga/fetchById", async (mangaId, { rejectWithValue }) => {
  try {
    return await fetchMangaDetails(mangaId);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося завантажити глави");
  }
});

export const deleteMangaThunk = createAsyncThunk<
  { deletedId: number; mangas: MangaListItem[]; groups: MangaGroup[] },
  number,
  { rejectValue: string }
>("manga/delete", async (mangaId, { rejectWithValue }) => {
  try {
    return await deleteManga(mangaId);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося видалити мангу");
  }
});

export const checkUpdatesThunk = createAsyncThunk<
  UpdateCheckResult,
  void,
  { rejectValue: string }
>("manga/checkUpdates", async (_, { rejectWithValue }) => {
  try {
    return await checkMangaUpdates();
  } catch (err) {
    return rejectWithValue(
      err instanceof Error ? err.message : "Не вдалося перевірити оновлення",
    );
  }
});

export const acknowledgeUpdatesThunk = createAsyncThunk<
  number,
  number,
  { rejectValue: string }
>("manga/acknowledgeUpdates", async (mangaId, { rejectWithValue }) => {
  try {
    const res = await acknowledgeMangaUpdates(mangaId);
    return res.acknowledgedId;
  } catch (err) {
    return rejectWithValue(
      err instanceof Error ? err.message : "Не вдалося скинути позначку оновлення",
    );
  }
});

export const updateMangaRatingThunk = createAsyncThunk<
  { manga: MangaRecord; mangas: MangaListItem[]; groups: MangaGroup[] },
  { mangaId: number; rating: number | null },
  { rejectValue: string }
>("manga/updateRating", async ({ mangaId, rating }, { rejectWithValue }) => {
  try {
    return await updateMangaRating(mangaId, rating);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося зберегти рейтинг");
  }
});

export const createGroupThunk = createAsyncThunk<
  GroupMutationResult,
  { title: string; mangaIds: number[] },
  { rejectValue: string }
>("manga/createGroup", async ({ title, mangaIds }, { rejectWithValue }) => {
  try {
    return await createGroup(title, mangaIds);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося створити групу");
  }
});

export const updateGroupThunk = createAsyncThunk<
  GroupMutationResult,
  { groupId: number; title?: string; mangaIds?: number[] },
  { rejectValue: string }
>("manga/updateGroup", async ({ groupId, title, mangaIds }, { rejectWithValue }) => {
  try {
    const payload: { title?: string; mangaIds?: number[] } = {};
    if (title !== undefined) payload.title = title;
    if (mangaIds !== undefined) payload.mangaIds = mangaIds;
    return await updateGroup(groupId, payload);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося оновити групу");
  }
});

export const deleteGroupThunk = createAsyncThunk<
  { deletedGroupId: number; groups: MangaGroup[]; mangas: MangaListItem[] },
  number,
  { rejectValue: string }
>("manga/deleteGroup", async (groupId, { rejectWithValue }) => {
  try {
    return await deleteGroup(groupId);
  } catch (err) {
    return rejectWithValue(err instanceof Error ? err.message : "Не вдалося розформувати групу");
  }
});

export const updateGroupRatingThunk = createAsyncThunk<
  GroupMutationResult,
  { groupId: number; rating: number | null },
  { rejectValue: string }
>("manga/updateGroupRating", async ({ groupId, rating }, { rejectWithValue }) => {
  try {
    return await updateGroupRating(groupId, rating);
  } catch (err) {
    return rejectWithValue(
      err instanceof Error ? err.message : "Не вдалося зберегти рейтинг групи",
    );
  }
});

const syncCurrentMangaFromList = (
  currentManga: MangaWithChapters | null,
  mangas: MangaListItem[],
): MangaWithChapters | null => {
  if (!currentManga) {
    return null;
  }
  const updated = mangas.find((item) => item.id === currentManga.manga.id);
  if (!updated) {
    return currentManga;
  }
  return {
    ...currentManga,
    manga: updated,
  };
};

const mangaSlice = createSlice({
  name: "manga",
  initialState,
  reducers: {
    clearMangaError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(parseMangaThunk.pending, (state) => {
        state.isParsing = true;
        state.error = null;
      })
      .addCase(parseMangaThunk.fulfilled, (state, action) => {
        state.isParsing = false;
        state.currentManga = action.payload;
      })
      .addCase(parseMangaThunk.rejected, (state, action) => {
        state.isParsing = false;
        state.error = action.payload ?? "Помилка парсингу";
      })
      .addCase(fetchMangasThunk.pending, (state) => {
        state.isLoadingList = true;
      })
      .addCase(fetchMangasThunk.fulfilled, (state, action) => {
        state.isLoadingList = false;
        state.mangas = action.payload;
      })
      .addCase(fetchMangasThunk.rejected, (state, action) => {
        state.isLoadingList = false;
        state.error = action.payload ?? "Помилка завантаження списку";
      })
      .addCase(fetchGroupsThunk.fulfilled, (state, action) => {
        state.groups = action.payload;
      })
      .addCase(fetchMangaDetailsThunk.pending, (state) => {
        state.isLoadingDetails = true;
        state.error = null;
      })
      .addCase(fetchMangaDetailsThunk.fulfilled, (state, action) => {
        state.isLoadingDetails = false;
        state.currentManga = action.payload;
      })
      .addCase(fetchMangaDetailsThunk.rejected, (state, action) => {
        state.isLoadingDetails = false;
        state.error = action.payload ?? "Помилка завантаження глав";
      })
      .addCase(deleteMangaThunk.pending, (state, action) => {
        state.deletingId = action.meta.arg;
        state.error = null;
      })
      .addCase(deleteMangaThunk.fulfilled, (state, action) => {
        state.deletingId = null;
        state.mangas = action.payload.mangas;
        state.groups = action.payload.groups;
        if (state.currentManga?.manga.id === action.payload.deletedId) {
          state.currentManga = null;
        }
      })
      .addCase(deleteMangaThunk.rejected, (state, action) => {
        state.deletingId = null;
        state.error = action.payload ?? "Не вдалося видалити мангу";
      })
      .addCase(checkUpdatesThunk.pending, (state) => {
        state.isCheckingUpdates = true;
      })
      .addCase(checkUpdatesThunk.fulfilled, (state, action) => {
        state.isCheckingUpdates = false;
        state.mangas = action.payload.mangas;
        state.groups = action.payload.groups;
      })
      .addCase(checkUpdatesThunk.rejected, (state) => {
        state.isCheckingUpdates = false;
      })
      .addCase(acknowledgeUpdatesThunk.fulfilled, (state, action) => {
        const mangaId = action.payload;
        state.mangas = state.mangas.map((item) =>
          item.id === mangaId
            ? { ...item, newVolumesCount: 0, newChaptersCount: 0 }
            : item,
        );
        state.groups = state.groups.map((group) => ({
          ...group,
          mangas: group.mangas.map((item) =>
            item.id === mangaId
              ? { ...item, newVolumesCount: 0, newChaptersCount: 0 }
              : item,
          ),
          hasUpdates: group.mangas.some(
            (item) =>
              item.id !== mangaId &&
              (item.newVolumesCount > 0 || item.newChaptersCount > 0),
          ),
        }));
        if (state.currentManga?.manga.id === mangaId) {
          state.currentManga = {
            ...state.currentManga,
            manga: {
              ...state.currentManga.manga,
              newVolumesCount: 0,
              newChaptersCount: 0,
            },
          };
        }
      })
      .addCase(updateMangaRatingThunk.pending, (state, action) => {
        state.ratingMangaId = action.meta.arg.mangaId;
        state.error = null;
      })
      .addCase(updateMangaRatingThunk.fulfilled, (state, action) => {
        state.ratingMangaId = null;
        state.mangas = action.payload.mangas;
        state.groups = action.payload.groups;
        if (state.currentManga?.manga.id === action.payload.manga.id) {
          state.currentManga = {
            ...state.currentManga,
            manga: action.payload.manga,
          };
        }
      })
      .addCase(updateMangaRatingThunk.rejected, (state, action) => {
        state.ratingMangaId = null;
        state.error = action.payload ?? "Не вдалося зберегти рейтинг";
      })
      .addCase(createGroupThunk.pending, (state) => {
        state.isMutatingGroup = true;
        state.error = null;
      })
      .addCase(createGroupThunk.fulfilled, (state, action) => {
        state.isMutatingGroup = false;
        state.groups = action.payload.groups;
        state.mangas = action.payload.mangas;
        state.currentManga = syncCurrentMangaFromList(
          state.currentManga,
          action.payload.mangas,
        );
      })
      .addCase(createGroupThunk.rejected, (state, action) => {
        state.isMutatingGroup = false;
        state.error = action.payload ?? "Не вдалося створити групу";
      })
      .addCase(updateGroupThunk.pending, (state) => {
        state.isMutatingGroup = true;
        state.error = null;
      })
      .addCase(updateGroupThunk.fulfilled, (state, action) => {
        state.isMutatingGroup = false;
        state.groups = action.payload.groups;
        state.mangas = action.payload.mangas;
        state.currentManga = syncCurrentMangaFromList(
          state.currentManga,
          action.payload.mangas,
        );
      })
      .addCase(updateGroupThunk.rejected, (state, action) => {
        state.isMutatingGroup = false;
        state.error = action.payload ?? "Не вдалося оновити групу";
      })
      .addCase(deleteGroupThunk.pending, (state) => {
        state.isMutatingGroup = true;
        state.error = null;
      })
      .addCase(deleteGroupThunk.fulfilled, (state, action) => {
        state.isMutatingGroup = false;
        state.groups = action.payload.groups;
        state.mangas = action.payload.mangas;
        state.currentManga = syncCurrentMangaFromList(
          state.currentManga,
          action.payload.mangas,
        );
      })
      .addCase(deleteGroupThunk.rejected, (state, action) => {
        state.isMutatingGroup = false;
        state.error = action.payload ?? "Не вдалося розформувати групу";
      })
      .addCase(updateGroupRatingThunk.pending, (state, action) => {
        state.ratingGroupId = action.meta.arg.groupId;
        state.error = null;
      })
      .addCase(updateGroupRatingThunk.fulfilled, (state, action) => {
        state.ratingGroupId = null;
        state.groups = action.payload.groups;
        state.mangas = action.payload.mangas;
      })
      .addCase(updateGroupRatingThunk.rejected, (state, action) => {
        state.ratingGroupId = null;
        state.error = action.payload ?? "Не вдалося зберегти рейтинг групи";
      });
  },
});

export const { clearMangaError } = mangaSlice.actions;
export default mangaSlice.reducer;
