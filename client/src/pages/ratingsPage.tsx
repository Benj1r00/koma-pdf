import { useEffect } from "react";
import { Link } from "react-router-dom";
import { MangaCover } from "../components/MangaCover.tsx";
import { RatingPicker } from "../components/RatingPicker.tsx";
import { useAppDispatch, useAppSelector } from "../store/hooks.ts";
import {
  fetchGroupsThunk,
  fetchMangasThunk,
  updateGroupRatingThunk,
  updateMangaRatingThunk,
} from "../store/slices/mangaSlice.ts";
import type { MangaGroup, MangaListItem } from "../types/manga.ts";
import styles from "./ratingsPage.module.scss";

type RatingEntry =
  | { kind: "group"; group: MangaGroup }
  | { kind: "manga"; manga: MangaListItem };

const getEntryKey = (entry: RatingEntry): string =>
  entry.kind === "group" ? `group-${entry.group.id}` : `manga-${entry.manga.id}`;

const getEntryRating = (entry: RatingEntry): number | null =>
  entry.kind === "group" ? entry.group.rating : entry.manga.rating;

const getEntryTitle = (entry: RatingEntry): string =>
  entry.kind === "group" ? entry.group.title : entry.manga.title;

const getEntryCompleted = (entry: RatingEntry): boolean =>
  entry.kind === "group" ? entry.group.isCompleted : entry.manga.isCompleted;

function RatingsPage() {
  const dispatch = useAppDispatch();
  const { mangas, groups, isLoadingList, ratingMangaId, ratingGroupId } = useAppSelector(
    (state) => state.manga,
  );

  useEffect(() => {
    if (mangas.length === 0) {
      void dispatch(fetchMangasThunk());
    }
    if (groups.length === 0) {
      void dispatch(fetchGroupsThunk());
    }
  }, [dispatch, mangas.length, groups.length]);

  const entries: RatingEntry[] = [
    ...groups.map((group): RatingEntry => ({ kind: "group", group })),
    ...mangas
      .filter((manga) => manga.groupId === null)
      .map((manga): RatingEntry => ({ kind: "manga", manga })),
  ];

  const ratedEntries = entries
    .filter((entry) => getEntryRating(entry) !== null)
    .sort(
      (a, b) =>
        (getEntryRating(b) ?? 0) - (getEntryRating(a) ?? 0) ||
        getEntryTitle(a).localeCompare(getEntryTitle(b)),
    );

  const awaitingEntries = entries.filter(
    (entry) => getEntryCompleted(entry) && getEntryRating(entry) === null,
  );

  const handleRateEntry = (entry: RatingEntry, rating: number | null) => {
    if (entry.kind === "group") {
      void dispatch(updateGroupRatingThunk({ groupId: entry.group.id, rating }));
    } else {
      void dispatch(updateMangaRatingThunk({ mangaId: entry.manga.id, rating }));
    }
  };

  const renderEntryCard = (entry: RatingEntry, rankIndex: number | null) => {
    if (entry.kind === "group") {
      const { group } = entry;
      const leadManga = group.mangas[0];

      return (
        <article key={getEntryKey(entry)} className={styles.card}>
          <div className={styles.cardLeft}>
            {rankIndex !== null && <span className={styles.rank}>#{rankIndex + 1}</span>}
            {leadManga && (
              <MangaCover
                mangaId={leadManga.id}
                title={group.title}
                hasCover={Boolean(leadManga.coverUrl)}
                className={styles.cover}
                fallbackClassName={styles.coverFallback}
              />
            )}
            <div className={styles.info}>
              <div className={styles.titleRow}>
                <span className={styles.groupBadge}>Група · {group.mangas.length} ч.</span>
                {leadManga ? (
                  <Link to={`/manga/${leadManga.id}`} className={styles.titleLink}>
                    {group.title}
                  </Link>
                ) : (
                  <span className={styles.titleLink}>{group.title}</span>
                )}
              </div>
              <span className={styles.meta}>
                Скачано глав: {group.convertedChaptersCount} з {group.chaptersCount}
              </span>
              <div className={styles.partLinks}>
                {group.mangas.map((part, idx) => (
                  <Link key={part.id} to={`/manga/${part.id}`} className={styles.partLink}>
                    Ч.{idx + 1}: {part.title}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.cardRight}>
            {group.rating !== null && (
              <span className={styles.scoreBadge}>★ {group.rating}/10</span>
            )}
            <RatingPicker
              value={group.rating}
              disabled={ratingGroupId === group.id}
              onChange={(nextRating) => handleRateEntry(entry, nextRating)}
            />
          </div>
        </article>
      );
    }

    const { manga } = entry;
    return (
      <article key={getEntryKey(entry)} className={styles.card}>
        <div className={styles.cardLeft}>
          {rankIndex !== null && <span className={styles.rank}>#{rankIndex + 1}</span>}
          <MangaCover
            mangaId={manga.id}
            title={manga.title}
            hasCover={Boolean(manga.coverUrl)}
            className={styles.cover}
            fallbackClassName={styles.coverFallback}
          />
          <div className={styles.info}>
            <Link to={`/manga/${manga.id}`} className={styles.titleLink}>
              {manga.title}
            </Link>
            <span className={styles.meta}>
              Скачано глав: {manga.convertedChaptersCount} з {manga.chaptersCount}
            </span>
          </div>
        </div>

        <div className={styles.cardRight}>
          {manga.rating !== null && (
            <span className={styles.scoreBadge}>★ {manga.rating}/10</span>
          )}
          <RatingPicker
            value={manga.rating}
            disabled={ratingMangaId === manga.id}
            onChange={(nextRating) => handleRateEntry(entry, nextRating)}
          />
        </div>
      </article>
    );
  };

  return (
    <main className={styles.page}>
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <h1 className={styles.sectionTitle}>Мій рейтинг манги</h1>
          {ratedEntries.length > 0 && (
            <p className={styles.sectionSubtitle}>Оцінено: {ratedEntries.length}</p>
          )}
        </div>

        {isLoadingList && mangas.length === 0 ? (
          <p className={styles.sectionSubtitle}>Завантаження...</p>
        ) : ratedEntries.length === 0 && awaitingEntries.length === 0 ? (
          <div className={styles.emptyBox}>
            <h2 className={styles.emptyTitle}>Поки що немає повністю прочитаних манг</h2>
            <p className={styles.emptyText}>
              Щоб оцінити мангу (або всю групу частин), спочатку скачайте всі глави у PDF у
              розділі «Каталог і скачування».
            </p>
            <Link to="/" className={styles.catalogLink}>
              Перейти до каталогу
            </Link>
          </div>
        ) : ratedEntries.length === 0 ? (
          <div className={styles.emptyBox}>
            <h2 className={styles.emptyTitle}>Оцінених манг ще немає</h2>
            <p className={styles.emptyText}>
              Нижче є манги й групи, у яких уже скачані всі глави — оберіть оцінку від 1 до 10.
            </p>
          </div>
        ) : (
          <div className={styles.list}>
            {ratedEntries.map((entry, index) => renderEntryCard(entry, index))}
          </div>
        )}
      </section>

      {awaitingEntries.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Повністю скачані — очікують оцінки</h2>
            <p className={styles.sectionSubtitle}>{awaitingEntries.length} шт.</p>
          </div>

          <div className={styles.list}>
            {awaitingEntries.map((entry) => renderEntryCard(entry, null))}
          </div>
        </section>
      )}
    </main>
  );
}

export default RatingsPage;
