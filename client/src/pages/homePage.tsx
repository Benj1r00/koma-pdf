import { useEffect, useState, type ChangeEvent, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MangaCover } from "../components/MangaCover.tsx";
import { useAppDispatch, useAppSelector } from "../store/hooks.ts";
import {
  clearMangaError,
  createGroupThunk,
  deleteGroupThunk,
  deleteMangaThunk,
  fetchGroupsThunk,
  fetchMangasThunk,
  parseMangaThunk,
  updateGroupThunk,
} from "../store/slices/mangaSlice.ts";
import type { MangaGroup, MangaListItem } from "../types/manga.ts";
import styles from "./homePage.module.scss";

const isValidHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const getUpdateLabel = (manga: MangaListItem): string | null => {
  if (manga.newVolumesCount > 0) {
    return manga.newVolumesCount === 1
      ? "Вийшов додатковий том"
      : `Вийшли нові томи (+${manga.newVolumesCount})`;
  }
  if (manga.newChaptersCount > 0) {
    return `Вийшли нові глави (+${manga.newChaptersCount})`;
  }
  return null;
};

function HomePage() {
  const [mangaUrl, setMangaUrl] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const [isGroupEditorOpen, setIsGroupEditorOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupMangaIds, setGroupMangaIds] = useState<number[]>([]);
  const [groupError, setGroupError] = useState<string | null>(null);

  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const {
    mangas,
    groups,
    isParsing,
    isCheckingUpdates,
    isMutatingGroup,
    deletingId,
    error: apiError,
  } = useAppSelector((state) => state.manga);

  useEffect(() => {
    void dispatch(fetchMangasThunk());
    void dispatch(fetchGroupsThunk());
  }, [dispatch]);

  const ungroupedMangas = mangas.filter((manga) => manga.groupId === null);

  const candidateMangas = mangas.filter(
    (manga) => manga.groupId === null || manga.groupId === editingGroupId,
  );

  const handleUrlChange = (event: ChangeEvent<HTMLInputElement>) => {
    setMangaUrl(event.target.value);
    if (validationError) {
      setValidationError(null);
    }
    if (apiError) {
      dispatch(clearMangaError());
    }
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUrl = mangaUrl.trim();

    if (!trimmedUrl) {
      setValidationError("Вставте посилання на мангу перед парсингом.");
      return;
    }

    if (!isValidHttpUrl(trimmedUrl)) {
      setValidationError("Введіть коректний URL (починається з http:// або https://).");
      return;
    }

    try {
      const result = await dispatch(parseMangaThunk(trimmedUrl)).unwrap();
      setMangaUrl("");
      navigate(`/manga/${result.manga.id}`);
    } catch {
      // Помилка відображається через apiError зі стору
    }
  };

  const handleDeleteManga = (mangaId: number) => {
    void dispatch(deleteMangaThunk(mangaId));
  };

  const openCreateGroup = () => {
    setEditingGroupId(null);
    setGroupTitle("");
    setGroupMangaIds([]);
    setGroupError(null);
    setIsGroupEditorOpen(true);
  };

  const openEditGroup = (group: MangaGroup) => {
    setEditingGroupId(group.id);
    setGroupTitle(group.title);
    setGroupMangaIds(group.mangas.map((manga) => manga.id));
    setGroupError(null);
    setIsGroupEditorOpen(true);
  };

  const closeGroupEditor = () => {
    setIsGroupEditorOpen(false);
    setEditingGroupId(null);
    setGroupTitle("");
    setGroupMangaIds([]);
    setGroupError(null);
  };

  const toggleGroupCandidate = (mangaId: number) => {
    setGroupMangaIds((prev) =>
      prev.includes(mangaId) ? prev.filter((id) => id !== mangaId) : [...prev, mangaId],
    );
    if (groupError) {
      setGroupError(null);
    }
  };

  const handleSaveGroup = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = groupTitle.trim();

    if (!trimmedTitle) {
      setGroupError("Введіть назву групи.");
      return;
    }

    if (groupMangaIds.length === 0) {
      setGroupError("Оберіть хоча б одну мангу для групи.");
      return;
    }

    try {
      if (editingGroupId === null) {
        await dispatch(
          createGroupThunk({ title: trimmedTitle, mangaIds: groupMangaIds }),
        ).unwrap();
      } else {
        await dispatch(
          updateGroupThunk({
            groupId: editingGroupId,
            title: trimmedTitle,
            mangaIds: groupMangaIds,
          }),
        ).unwrap();
      }
      closeGroupEditor();
    } catch (err) {
      setGroupError(typeof err === "string" ? err : "Не вдалося зберегти групу");
    }
  };

  const handleDisbandGroup = (groupId: number) => {
    void dispatch(deleteGroupThunk(groupId));
  };

  const renderMangaRow = (manga: MangaListItem, partIndex: number | null, rowClassName: string) => {
    const updateLabel = getUpdateLabel(manga);
    return (
      <div key={manga.id} className={rowClassName}>
        <Link to={`/manga/${manga.id}`} className={styles.savedLink}>
          <MangaCover
            mangaId={manga.id}
            title={manga.title}
            hasCover={Boolean(manga.coverUrl)}
            className={styles.savedCover}
            fallbackClassName={styles.savedCoverFallback}
          />
          <div className={styles.savedInfo}>
            <span className={styles.savedName}>
              {partIndex !== null ? `Частина ${partIndex + 1}: ` : ""}
              {manga.title}
            </span>
            <div className={styles.savedMetaRow}>
              <span className={styles.savedMeta}>
                {manga.convertedChaptersCount > 0
                  ? `${manga.convertedChaptersCount}/${manga.chaptersCount} глав`
                  : `${manga.chaptersCount} глав`}
              </span>
              {updateLabel && <span className={styles.newVolumeBadge}>{updateLabel}</span>}
              {partIndex === null && manga.rating !== null && (
                <span className={styles.ratingBadge}>★ {manga.rating}/10</span>
              )}
              {partIndex === null && manga.isCompleted && manga.rating === null && (
                <span className={styles.readyToRateBadge}>Прочитано · Оцінити</span>
              )}
            </div>
          </div>
        </Link>

        <button
          type="button"
          className={styles.deleteButton}
          disabled={deletingId === manga.id}
          onClick={() => handleDeleteManga(manga.id)}
        >
          {deletingId === manga.id ? "Видалення..." : "Видалити"}
        </button>
      </div>
    );
  };

  const errorMessage = validationError ?? apiError;

  return (
    <main className={styles.page}>
      <section className={styles.parseSection}>
        <form className={styles.parseForm} onSubmit={handleSubmit} noValidate>
          <input
            type="url"
            className={styles.urlInput}
            placeholder="Вставте URL манги для парсингу..."
            value={mangaUrl}
            onChange={handleUrlChange}
            disabled={isParsing}
            aria-label="URL манги для парсингу"
          />
          <button type="submit" className={styles.parseButton} disabled={isParsing}>
            {isParsing ? "Парсинг..." : "Спарсити"}
          </button>
        </form>

        {isParsing && (
          <p className={styles.formHint} role="status">
            Отримуємо список глав із сайту... Це може зайняти кілька секунд.
          </p>
        )}

        {errorMessage && (
          <p className={styles.formError} role="alert">
            {errorMessage}
          </p>
        )}
      </section>

      {mangas.length > 0 && (
        <section className={styles.savedSection}>
          <div className={styles.savedHeader}>
            <div className={styles.savedHeaderLeft}>
              <h2 className={styles.savedTitle}>Збережено в базі даних</h2>
              {isCheckingUpdates && (
                <span className={styles.checkingBadge}>Перевірка нових томів...</span>
              )}
            </div>

            {!isGroupEditorOpen && ungroupedMangas.length > 0 && (
              <button
                type="button"
                className={styles.createGroupButton}
                onClick={openCreateGroup}
              >
                + Створити групу
              </button>
            )}
          </div>

          {isGroupEditorOpen && (
            <form className={styles.groupEditor} onSubmit={handleSaveGroup}>
              <h3 className={styles.groupEditorTitle}>
                {editingGroupId === null ? "Нова група тайтлів" : "Редагувати групу"}
              </h3>

              <input
                type="text"
                className={styles.groupNameInput}
                placeholder="Назва групи (напр. Нет игры — нет жизни)"
                value={groupTitle}
                onChange={(event) => {
                  setGroupTitle(event.target.value);
                  if (groupError) setGroupError(null);
                }}
              />

              <div className={styles.groupCandidates}>
                {candidateMangas.map((manga) => {
                  const orderIndex = groupMangaIds.indexOf(manga.id);
                  const checked = orderIndex !== -1;
                  return (
                    <label key={manga.id} className={styles.groupCandidateItem}>
                      <input
                        type="checkbox"
                        className={styles.candidateCheckbox}
                        checked={checked}
                        onChange={() => toggleGroupCandidate(manga.id)}
                      />
                      <span className={styles.candidateTitle}>
                        {manga.title} ({manga.chaptersCount} глав)
                      </span>
                      {checked && (
                        <span className={styles.candidateOrder}>Частина {orderIndex + 1}</span>
                      )}
                    </label>
                  );
                })}
              </div>

              {groupError && (
                <p className={styles.groupEditorError} role="alert">
                  {groupError}
                </p>
              )}

              <div className={styles.groupEditorActions}>
                <button
                  type="submit"
                  className={styles.saveGroupButton}
                  disabled={isMutatingGroup}
                >
                  {isMutatingGroup
                    ? "Збереження..."
                    : editingGroupId === null
                      ? "Об'єднати в групу"
                      : "Зберегти зміни"}
                </button>
                <button
                  type="button"
                  className={styles.cancelGroupButton}
                  onClick={closeGroupEditor}
                >
                  Скасувати
                </button>
              </div>
            </form>
          )}

          <div className={styles.savedList}>
            {groups.map((group) => (
              <div
                key={`group-${group.id}`}
                className={`${styles.groupCard} ${
                  group.hasUpdates ? styles.groupCardUpdated : ""
                }`}
              >
                <div className={styles.groupCardHeader}>
                  <div className={styles.groupHeaderMain}>
                    <div className={styles.groupTitleRow}>
                      <span className={styles.groupTag}>Група</span>
                      <h3 className={styles.groupTitle}>{group.title}</h3>
                    </div>
                    <div className={styles.savedMetaRow}>
                      <span className={styles.savedMeta}>
                        {group.mangas.length} ч. · {group.convertedChaptersCount}/
                        {group.chaptersCount} глав
                      </span>
                      {group.hasUpdates && (
                        <span className={styles.newVolumeBadge}>Є оновлення</span>
                      )}
                      {group.rating !== null && (
                        <span className={styles.ratingBadge}>★ {group.rating}/10</span>
                      )}
                      {group.isCompleted && group.rating === null && (
                        <span className={styles.readyToRateBadge}>Прочитано · Оцінити</span>
                      )}
                    </div>
                  </div>

                  <div className={styles.groupActions}>
                    <button
                      type="button"
                      className={styles.groupActionButton}
                      disabled={isMutatingGroup}
                      onClick={() => openEditGroup(group)}
                    >
                      Редагувати
                    </button>
                    <button
                      type="button"
                      className={styles.groupActionButton}
                      disabled={isMutatingGroup}
                      onClick={() => handleDisbandGroup(group.id)}
                    >
                      Розформувати
                    </button>
                  </div>
                </div>

                <div className={styles.groupParts}>
                  {group.mangas.map((manga, idx) =>
                    renderMangaRow(manga, idx, styles.groupPartItem),
                  )}
                </div>
              </div>
            ))}

            {ungroupedMangas.map((manga) =>
              renderMangaRow(
                manga,
                null,
                `${styles.savedItem} ${getUpdateLabel(manga) ? styles.savedItemUpdated : ""}`,
              ),
            )}
          </div>
        </section>
      )}
    </main>
  );
}

export default HomePage;
