import { useEffect, useMemo, useRef, useState, type SubmitEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  cancelDownloadJob,
  DownloadCancelledError,
  downloadChaptersPdfWithProgress,
  downloadJobFileViaBrowser,
  openLibraryFolder,
  type DownloadProgressSnapshot,
  type DownloadStage,
} from "../api/mangaApi.ts";
import { MangaCover } from "../components/MangaCover.tsx";
import { RatingPicker } from "../components/RatingPicker.tsx";
import { useAppDispatch, useAppSelector } from "../store/hooks.ts";
import {
  acknowledgeUpdatesThunk,
  fetchGroupsThunk,
  fetchMangaDetailsThunk,
  updateGroupRatingThunk,
  updateMangaRatingThunk,
} from "../store/slices/mangaSlice.ts";
import type { ChapterInfo } from "../types/manga.ts";
import styles from "./mangaPage.module.scss";

type ViewMode = "volumes" | "chapters";

interface VolumeGroup {
  volume: string;
  chapters: ChapterInfo[];
  chapterIds: number[];
  firstNumber: string;
  lastNumber: string;
  allConverted: boolean;
  someConverted: boolean;
}

const STAGE_LABELS: Record<DownloadStage, string> = {
  preparing: "Підготовка",
  parsing: "Парсинг сторінок",
  downloading: "Завантаження зображень",
  building_pdf: "Формування PDF",
  done: "Готово!",
  cancelled: "Скасовано",
  error: "Помилка",
};

function MangaPage() {
  const { id } = useParams<{ id: string }>();
  const mangaId = Number(id);
  const isValidId = Number.isInteger(mangaId) && mangaId > 0;

  const dispatch = useAppDispatch();
  const {
    currentManga,
    groups,
    isLoadingDetails,
    ratingMangaId,
    ratingGroupId,
    error: storeError,
  } = useAppSelector((state) => state.manga);

  const [viewMode, setViewMode] = useState<ViewMode>("chapters");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [collapsedVolumes, setCollapsedVolumes] = useState<Record<string, boolean>>({});
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [rangeError, setRangeError] = useState<string | null>(null);

  const [isDownloading, setIsDownloading] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressSnapshot | null>(null);
  const [savedResult, setSavedResult] = useState<{
    jobId: string;
    filename: string;
    savedPath: string;
  } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const lastChapterAnchorRef = useRef<number | null>(null);
  const lastVolumeAnchorRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isValidId) {
      return;
    }
    if (currentManga?.manga.id !== mangaId) {
      void dispatch(fetchMangaDetailsThunk(mangaId));
    }
  }, [dispatch, isValidId, mangaId, currentManga?.manga.id]);

  useEffect(() => {
    if (currentManga?.manga.groupId && groups.length === 0) {
      void dispatch(fetchGroupsThunk());
    }
  }, [dispatch, currentManga?.manga.groupId, groups.length]);

  useEffect(() => {
    if (
      isValidId &&
      currentManga?.manga.id === mangaId &&
      (currentManga.manga.newVolumesCount > 0 || currentManga.manga.newChaptersCount > 0)
    ) {
      void dispatch(acknowledgeUpdatesThunk(mangaId));
    }
  }, [
    dispatch,
    isValidId,
    mangaId,
    currentManga?.manga.id,
    currentManga?.manga.newVolumesCount,
    currentManga?.manga.newChaptersCount,
  ]);

  const manga = currentManga?.manga.id === mangaId ? currentManga.manga : null;
  const chapters = useMemo(
    () => (currentManga?.manga.id === mangaId ? currentManga.chapters : []),
    [currentManga, mangaId],
  );

  const currentGroup = manga?.groupId
    ? (groups.find((group) => group.id === manga.groupId) ?? null)
    : null;

  const volumeGroups = useMemo<VolumeGroup[]>(() => {
    const groupsMap = new Map<string, ChapterInfo[]>();
    for (const chapter of chapters) {
      const list = groupsMap.get(chapter.volume);
      if (list) {
        list.push(chapter);
      } else {
        groupsMap.set(chapter.volume, [chapter]);
      }
    }

    return Array.from(groupsMap.entries()).map(([volume, groupChapters]) => {
      const convertedCount = groupChapters.filter((ch) => ch.convertedToPdf).length;
      return {
        volume,
        chapters: groupChapters,
        chapterIds: groupChapters.map((ch) => ch.id),
        firstNumber: groupChapters[0]?.number ?? "",
        lastNumber: groupChapters[groupChapters.length - 1]?.number ?? "",
        allConverted: convertedCount === groupChapters.length && groupChapters.length > 0,
        someConverted: convertedCount > 0 && convertedCount < groupChapters.length,
      };
    });
  }, [chapters]);

  const chapterIndexMap = useMemo(() => {
    const map = new Map<number, number>();
    chapters.forEach((chapter, index) => {
      map.set(chapter.id, index);
    });
    return map;
  }, [chapters]);

  const unconvertedChapterIds = useMemo(
    () => chapters.filter((chapter) => !chapter.convertedToPdf).map((chapter) => chapter.id),
    [chapters],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedVolumesCount = useMemo(
    () =>
      volumeGroups.filter((group) =>
        group.chapterIds.every((chapterId) => selectedSet.has(chapterId)),
      ).length,
    [volumeGroups, selectedSet],
  );

  if (!isValidId) {
    return (
      <main className={styles.page}>
        <Link to="/" className={styles.backLink}>
          ← На головну
        </Link>
        <p className={styles.errorMessage}>
          Оберіть мангу на головній сторінці або додайте нову за URL.
        </p>
      </main>
    );
  }

  const toggleChapter = (chapterIndex: number, chapterId: number, shiftKey: boolean) => {
    if (shiftKey && lastChapterAnchorRef.current !== null) {
      const start = Math.min(lastChapterAnchorRef.current, chapterIndex);
      const end = Math.max(lastChapterAnchorRef.current, chapterIndex);
      const rangeIds = chapters.slice(start, end + 1).map((item) => item.id);
      const shouldSelect = !selectedSet.has(chapterId);

      setSelectedIds((prev) => {
        const nextSet = new Set(prev);
        for (const idItem of rangeIds) {
          if (shouldSelect) {
            nextSet.add(idItem);
          } else {
            nextSet.delete(idItem);
          }
        }
        return Array.from(nextSet);
      });
      lastChapterAnchorRef.current = chapterIndex;
      return;
    }

    lastChapterAnchorRef.current = chapterIndex;
    setSelectedIds((prev) =>
      prev.includes(chapterId) ? prev.filter((item) => item !== chapterId) : [...prev, chapterId],
    );
  };

  const toggleVolume = (groupIndex: number, group: VolumeGroup, shiftKey: boolean) => {
    const allSelected = group.chapterIds.every((chapterId) => selectedSet.has(chapterId));

    if (shiftKey && lastVolumeAnchorRef.current !== null) {
      const start = Math.min(lastVolumeAnchorRef.current, groupIndex);
      const end = Math.max(lastVolumeAnchorRef.current, groupIndex);
      const targetGroups = volumeGroups.slice(start, end + 1);
      const shouldSelect = !allSelected;

      setSelectedIds((prev) => {
        const nextSet = new Set(prev);
        for (const target of targetGroups) {
          for (const chapterId of target.chapterIds) {
            if (shouldSelect) {
              nextSet.add(chapterId);
            } else {
              nextSet.delete(chapterId);
            }
          }
        }
        return Array.from(nextSet);
      });
      lastVolumeAnchorRef.current = groupIndex;
      return;
    }

    lastVolumeAnchorRef.current = groupIndex;
    if (allSelected) {
      const groupIdSet = new Set(group.chapterIds);
      setSelectedIds((prev) => prev.filter((chapterId) => !groupIdSet.has(chapterId)));
    } else {
      setSelectedIds((prev) => {
        const nextSet = new Set(prev);
        for (const chapterId of group.chapterIds) {
          nextSet.add(chapterId);
        }
        return Array.from(nextSet);
      });
    }
  };

  const toggleVolumeCollapse = (volume: string) => {
    setCollapsedVolumes((prev) => ({
      ...prev,
      [volume]: !prev[volume],
    }));
  };

  const selectAll = () => {
    setRangeError(null);
    setSelectedIds(chapters.map((chapter) => chapter.id));
  };

  const selectUnconverted = () => {
    setRangeError(null);
    setSelectedIds(unconvertedChapterIds);
  };

  const clearSelection = () => {
    setRangeError(null);
    setSelectedIds([]);
  };

  const handleApplyRange = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRangeError(null);

    const fromNum = Number(rangeFrom.trim());
    const toNum = Number(rangeTo.trim());

    if (!rangeFrom.trim() || !rangeTo.trim() || Number.isNaN(fromNum) || Number.isNaN(toNum)) {
      setRangeError(
        viewMode === "volumes"
          ? "Вкажіть номери томів «з» і «по»."
          : "Вкажіть номери глав «з» і «по».",
      );
      return;
    }

    const minVal = Math.min(fromNum, toNum);
    const maxVal = Math.max(fromNum, toNum);

    if (viewMode === "volumes") {
      const matchedIds = volumeGroups
        .filter((group) => {
          const vol = Number(group.volume);
          return !Number.isNaN(vol) && vol >= minVal && vol <= maxVal;
        })
        .flatMap((group) => group.chapterIds);

      if (matchedIds.length === 0) {
        setRangeError(`Томи в діапазоні ${minVal}–${maxVal} не знайдені.`);
        return;
      }

      setSelectedIds((prev) => Array.from(new Set([...prev, ...matchedIds])));
      return;
    }

    const matchedChapterIds = chapters
      .filter((chapter) => {
        const num = Number(chapter.number);
        return !Number.isNaN(num) && num >= minVal && num <= maxVal;
      })
      .map((chapter) => chapter.id);

    if (matchedChapterIds.length === 0) {
      setRangeError(`Глави в діапазоні ${minVal}–${maxVal} не знайдені.`);
      return;
    }

    setSelectedIds((prev) => Array.from(new Set([...prev, ...matchedChapterIds])));
  };

  const handleDownloadPdf = async () => {
    if (selectedIds.length === 0 || isDownloading) {
      return;
    }

    setIsDownloading(true);
    setIsCancelling(false);
    setActiveJobId(null);
    setSavedResult(null);
    setDownloadError(null);
    setDownloadProgress({
      jobId: "",
      stage: "preparing",
      progress: 0,
      current: 0,
      total: 0,
      message: "Запуск задачі завантаження...",
      filename: null,
      savedPath: null,
      error: null,
    });

    try {
      const result = await downloadChaptersPdfWithProgress(
        mangaId,
        selectedIds,
        viewMode,
        (snapshot) => {
          setDownloadProgress(snapshot);
        },
        (jobId) => {
          setActiveJobId(jobId);
        },
      );
      setDownloadProgress(null);
      setSavedResult(result);

      void dispatch(fetchMangaDetailsThunk(mangaId));
      void dispatch(fetchGroupsThunk());
    } catch (err) {
      if (!(err instanceof DownloadCancelledError)) {
        setDownloadError(err instanceof Error ? err.message : "Не вдалося створити PDF");
      }
    } finally {
      setIsDownloading(false);
      setIsCancelling(false);
      setActiveJobId(null);
    }
  };

  const handleCancelDownload = async () => {
    if (!activeJobId || isCancelling) {
      return;
    }
    setIsCancelling(true);
    try {
      await cancelDownloadJob(activeJobId);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Не вдалося скасувати завантаження");
      setIsCancelling(false);
    }
  };

  return (
    <main className={styles.page}>
      <Link to="/" className={styles.backLink}>
        ← На головну
      </Link>

      {isLoadingDetails && !manga && (
        <p className={styles.statusMessage} role="status">
          Завантаження списку глав...
        </p>
      )}

      {storeError && (
        <p className={styles.errorMessage} role="alert">
          {storeError}
        </p>
      )}

      {manga && (
        <>
          {currentGroup && (
            <nav className={styles.groupBar} aria-label="Частини групи">
              <span className={styles.groupBarLabel}>Група «{currentGroup.title}»:</span>
              {currentGroup.mangas.map((part, index) => (
                <Link
                  key={part.id}
                  to={`/manga/${part.id}`}
                  onClick={() => {
                    setSelectedIds([]);
                    lastChapterAnchorRef.current = null;
                    lastVolumeAnchorRef.current = null;
                  }}
                  className={`${styles.groupPartLink} ${
                    part.id === manga.id ? styles.groupPartLinkActive : ""
                  }`}
                >
                  Частина {index + 1}: {part.title}
                </Link>
              ))}
            </nav>
          )}

          <header className={styles.header}>
            <div className={styles.headerInfo}>
              <MangaCover
                mangaId={manga.id}
                title={manga.title}
                hasCover={Boolean(manga.coverUrl)}
                className={styles.cover}
                fallbackClassName={styles.coverFallback}
              />
              <div>
                <h1 className={styles.title}>{manga.title}</h1>
                <p className={styles.subtitle}>
                  Томів: {volumeGroups.length} · Глав: {chapters.length} (скачано{" "}
                  {manga.convertedChaptersCount} з {chapters.length})
                </p>
              </div>
            </div>

            <button
              type="button"
              className={styles.downloadButton}
              disabled={selectedIds.length === 0 || isDownloading}
              onClick={handleDownloadPdf}
            >
              {isDownloading ? "Формування PDF..." : `Завантажити PDF (${selectedIds.length})`}
            </button>
          </header>

          {currentGroup ? (
            currentGroup.isCompleted ? (
              <section className={styles.ratingCard} aria-label="Оцінка групи">
                <div className={styles.ratingInfo}>
                  <span className={styles.ratingTitle}>
                    Усі частини групи «{currentGroup.title}» скачано — поставте спільну оцінку
                  </span>
                  <span className={styles.ratingSubtitle}>
                    {currentGroup.rating !== null
                      ? `Поточний рейтинг групи: ★ ${currentGroup.rating}/10`
                      : "Оцінка групи ще не виставлена"}
                  </span>
                </div>

                <RatingPicker
                  value={currentGroup.rating}
                  disabled={ratingGroupId === currentGroup.id}
                  onChange={(nextRating) =>
                    void dispatch(
                      updateGroupRatingThunk({ groupId: currentGroup.id, rating: nextRating }),
                    )
                  }
                />
              </section>
            ) : manga.isCompleted ? (
              <p className={styles.statusMessage}>
                Ця частина вже повністю скачана, але для спільної оцінки групи «{currentGroup.title}
                » потрібно скачати решту частин ({currentGroup.convertedChaptersCount}/
                {currentGroup.chaptersCount} глав).
              </p>
            ) : null
          ) : (
            manga.isCompleted && (
              <section className={styles.ratingCard} aria-label="Оцінка манги">
                <div className={styles.ratingInfo}>
                  <span className={styles.ratingTitle}>
                    Усі глави скачано — оцініть прочитану мангу
                  </span>
                  <span className={styles.ratingSubtitle}>
                    {manga.rating !== null
                      ? `Поточний рейтинг: ★ ${manga.rating}/10`
                      : "Оцінка ще не виставлена"}
                  </span>
                </div>

                <RatingPicker
                  value={manga.rating}
                  disabled={ratingMangaId === manga.id}
                  onChange={(nextRating) =>
                    void dispatch(updateMangaRatingThunk({ mangaId, rating: nextRating }))
                  }
                />
              </section>
            )
          )}

          <div className={styles.toolbar}>
            <div className={styles.toolbarTop}>
              <div className={styles.modeSwitcher} role="tablist" aria-label="Режим групування">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "volumes"}
                  className={`${styles.modeButton} ${
                    viewMode === "volumes" ? styles.modeButtonActive : ""
                  }`}
                  disabled={isDownloading}
                  onClick={() => setViewMode("volumes")}
                >
                  Тільки томи
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "chapters"}
                  className={`${styles.modeButton} ${
                    viewMode === "chapters" ? styles.modeButtonActive : ""
                  }`}
                  disabled={isDownloading}
                  onClick={() => setViewMode("chapters")}
                >
                  Томи та глави
                </button>
              </div>

              <div className={styles.toolbarActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={selectUnconverted}
                  disabled={unconvertedChapterIds.length === 0 || isDownloading}
                >
                  Обрати всі нескачані ({unconvertedChapterIds.length})
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={selectAll}
                  disabled={chapters.length === 0 || isDownloading}
                >
                  Обрати всі
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={clearSelection}
                  disabled={selectedIds.length === 0 || isDownloading}
                >
                  Скинути вибір
                </button>

                <span className={styles.selectionCount}>
                  {viewMode === "volumes"
                    ? `Томів: ${selectedVolumesCount} з ${volumeGroups.length} (${selectedIds.length} гл.)`
                    : `Обрано: ${selectedIds.length} з ${chapters.length}`}
                </span>
              </div>
            </div>

            <div className={styles.rangeBar}>
              <form className={styles.rangeForm} onSubmit={handleApplyRange}>
                <span className={styles.rangeLabel}>
                  {viewMode === "volumes" ? "Діапазон томів:" : "Діапазон глав:"}
                </span>
                <input
                  type="number"
                  step="any"
                  className={styles.rangeInput}
                  placeholder="з"
                  value={rangeFrom}
                  disabled={isDownloading}
                  onChange={(event) => setRangeFrom(event.target.value)}
                  aria-label="Початок діапазону"
                />
                <span className={styles.rangeLabel}>—</span>
                <input
                  type="number"
                  step="any"
                  className={styles.rangeInput}
                  placeholder="по"
                  value={rangeTo}
                  disabled={isDownloading}
                  onChange={(event) => setRangeTo(event.target.value)}
                  aria-label="Кінець діапазону"
                />
                <button
                  type="submit"
                  className={styles.secondaryButton}
                  disabled={chapters.length === 0 || isDownloading}
                >
                  Обрати діапазон
                </button>
              </form>

              <span className={styles.shiftHint}>Підказка: працює також Shift + клік</span>
            </div>
          </div>

          {rangeError && (
            <p className={styles.errorMessage} role="alert">
              {rangeError}
            </p>
          )}

          {downloadProgress &&
            ((isDownloading &&
              downloadProgress.stage !== "done" &&
              downloadProgress.progress < 100) ||
              downloadProgress.stage === "cancelled") && (
              <section className={styles.progressCard} aria-label="Прогрес створення PDF">
                <div className={styles.progressHeader}>
                  <span className={styles.progressTitle}>
                    {STAGE_LABELS[downloadProgress.stage]}
                  </span>
                  <div className={styles.progressHeaderRight}>
                    <span className={styles.progressPercent}>{downloadProgress.progress}%</span>
                    {isDownloading && (
                      <button
                        type="button"
                        className={styles.cancelProgressButton}
                        disabled={!activeJobId || isCancelling}
                        onClick={() => void handleCancelDownload()}
                      >
                        {isCancelling ? "Скасування..." : "Скасувати"}
                      </button>
                    )}
                  </div>
                </div>
                <div
                  className={styles.progressTrack}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={downloadProgress.progress}
                >
                  <div
                    className={styles.progressFill}
                    style={{ width: `${downloadProgress.progress}%` }}
                  />
                </div>
                <p className={styles.progressDetail}>{downloadProgress.message}</p>
              </section>
            )}

          {savedResult && !isDownloading && (
            <section className={styles.savedBanner} aria-label="Результат збереження">
              <div className={styles.savedBannerInfo}>
                <span className={styles.savedBannerTitle}>PDF збережено в папку бібліотеки</span>
                <code className={styles.savedBannerPath}>{savedResult.savedPath}</code>
              </div>
              <div className={styles.savedBannerActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void openLibraryFolder(savedResult.savedPath)}
                >
                  Відкрити папку
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void downloadJobFileViaBrowser(savedResult.jobId)}
                >
                  Копія через браузер
                </button>
              </div>
            </section>
          )}

          {downloadError && (
            <p className={styles.errorMessage} role="alert">
              {downloadError}
            </p>
          )}

          {viewMode === "volumes" ? (
            <div className={styles.chapterList}>
              {volumeGroups.map((group, groupIndex) => {
                const selectedInGroup = group.chapterIds.filter((idItem) =>
                  selectedSet.has(idItem),
                ).length;
                const allSelected = selectedInGroup === group.chapterIds.length;
                const someSelected = selectedInGroup > 0 && !allSelected;

                return (
                  <label key={group.volume} className={styles.volumeCardItem}>
                    <input
                      type="checkbox"
                      className={styles.checkbox}
                      checked={allSelected}
                      ref={(el) => {
                        if (el) {
                          el.indeterminate = someSelected;
                        }
                      }}
                      disabled={isDownloading}
                      onChange={(event) =>
                        toggleVolume(groupIndex, group, (event.nativeEvent as MouseEvent).shiftKey)
                      }
                    />
                    <span className={styles.chapterMain}>
                      <strong>Том {group.volume}</strong>{" "}
                      <span className={styles.chapterName}>
                        (глави {group.firstNumber}–{group.lastNumber}, всього{" "}
                        {group.chapters.length})
                      </span>
                    </span>
                    {group.allConverted && (
                      <span className={styles.convertedBadge}>вже були конвертовані</span>
                    )}
                    {group.someConverted && (
                      <span className={styles.partialBadge}>частково конвертовано</span>
                    )}
                  </label>
                );
              })}
            </div>
          ) : (
            <div className={styles.chapterList}>
              {volumeGroups.map((group, groupIndex) => {
                const selectedInGroup = group.chapterIds.filter((idItem) =>
                  selectedSet.has(idItem),
                ).length;
                const allSelected = selectedInGroup === group.chapterIds.length;
                const someSelected = selectedInGroup > 0 && !allSelected;
                const isCollapsed = Boolean(collapsedVolumes[group.volume]);

                return (
                  <section key={group.volume} className={styles.volumeGroup}>
                    <div className={styles.volumeHeader}>
                      <label className={styles.volumeSelectLabel}>
                        <input
                          type="checkbox"
                          className={styles.checkbox}
                          checked={allSelected}
                          ref={(el) => {
                            if (el) {
                              el.indeterminate = someSelected;
                            }
                          }}
                          disabled={isDownloading}
                          onChange={(event) =>
                            toggleVolume(
                              groupIndex,
                              group,
                              (event.nativeEvent as MouseEvent).shiftKey,
                            )
                          }
                        />
                        <span className={styles.volumeTitle}>Том {group.volume}</span>
                        <span className={styles.volumeCount}>
                          ({selectedInGroup}/{group.chapters.length} гл.)
                        </span>
                      </label>

                      <div className={styles.volumeHeaderRight}>
                        {group.allConverted && (
                          <span className={styles.convertedBadge}>вже були конвертовані</span>
                        )}
                        <button
                          type="button"
                          className={styles.collapseButton}
                          onClick={() => toggleVolumeCollapse(group.volume)}
                        >
                          {isCollapsed ? "Розгорнути" : "Згорнути"}
                        </button>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className={styles.volumeChapters}>
                        {group.chapters.map((chapter) => {
                          const checked = selectedSet.has(chapter.id);
                          const chapterIndex = chapterIndexMap.get(chapter.id) ?? 0;
                          return (
                            <label key={chapter.id} className={styles.chapterItem}>
                              <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={checked}
                                disabled={isDownloading}
                                onChange={(event) =>
                                  toggleChapter(
                                    chapterIndex,
                                    chapter.id,
                                    (event.nativeEvent as MouseEvent).shiftKey,
                                  )
                                }
                              />
                              <span className={styles.chapterMain}>
                                Глава {chapter.number}
                                {chapter.name ? (
                                  <span className={styles.chapterName}> — {chapter.name}</span>
                                ) : null}
                              </span>
                              {chapter.convertedToPdf && (
                                <span className={styles.convertedBadge}>вже були конвертовані</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}

export default MangaPage;
