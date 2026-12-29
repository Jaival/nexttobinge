import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { AddToWatchlistButton } from "@/components/add-to-watchlist-button";
import { TrailerButton } from "@/components/trailer-button";
import { AnimeStreamingLinks } from "@/components/where-to-watch";
import { EpisodeProgress } from "@/components/episode-progress";
import { MediaHero, DetailSection, PersonRail } from "@/components/media-detail";
import { MediaGrid } from "@/components/media-grid";
import { getAnimeDetails, getAnimeTitle, getAnimeDescription } from "@/lib/anilist";
import { absoluteUrl, mediaMetadata } from "@/lib/seo";
import { nullIfNotFound } from "@/lib/upstream";
import { parseMediaId } from "@/lib/utils";
import { animeGuide } from "@/lib/progress";
import type { MediaCardItem } from "@/components/media-card";

interface PageProps {
  params: Promise<{ id: string }>;
}

// ISR: nothing here reads cookies or headers, so each title is rendered on its first
// visit, cached, and refreshed at most hourly. The visitor's country is resolved in
// the browser (components/where-to-watch-client.tsx). An empty list prerenders nothing
// at build time; dynamicParams (default true) allows the rest on demand.
export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const animeId = parseMediaId((await params).id);
  const anime = animeId === null ? null : await getAnimeDetails(animeId).catch(nullIfNotFound);
  if (!anime) return {};

  return mediaMetadata({
    title: getAnimeTitle(anime),
    year: anime.seasonYear ? String(anime.seasonYear) : null,
    description: getAnimeDescription(anime),
    path: `/media/anime/${anime.id}`,
    kind: anime.format === "MOVIE" ? "movie" : "tv",
    images: [anime.bannerImage, anime.coverImage.extraLarge],
  });
}

export default async function AnimeDetailPage({ params }: PageProps) {
  const { id } = await params;
  const animeId = parseMediaId(id);
  if (animeId === null) notFound();

  const anime = await getAnimeDetails(animeId).catch(nullIfNotFound);
  if (!anime) notFound();

  const title = getAnimeTitle(anime);

  const cardItem: MediaCardItem = {
    id: anime.id,
    title,
    posterUrl: anime.coverImage.extraLarge,
    year: anime.seasonYear ? String(anime.seasonYear) : null,
    rating: anime.averageScore,
    type: "anime",
  };

  const overview = getAnimeDescription(anime);

  const characters = anime.characters.nodes.map((char) => ({
    id: char.id,
    name: char.name.full,
    image: char.image.large,
  }));

  const related: MediaCardItem[] = anime.relations.edges.slice(0, 12).map(({ node }) => ({
    id: node.id,
    title: node.title.english ?? node.title.romaji,
    posterUrl: node.coverImage.large,
    year: null,
    rating: null,
    type: "anime",
  }));

  const studios = anime.studios.nodes.map((s) => s.name).join(", ");
  // A film has nothing to track, and an unaired show nothing to watch yet.
  const tracksEpisodes = anime.format !== "MOVIE" && anime.status !== "NOT_YET_RELEASED";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": anime.format === "MOVIE" ? "Movie" : "TVSeries",
    name: title,
    alternateName: [anime.title.romaji, anime.title.native].filter((t) => t && t !== title),
    url: absoluteUrl(`/media/anime/${anime.id}`),
    image: anime.coverImage.extraLarge,
    description: overview ?? undefined,
    genre: anime.genres,
    numberOfEpisodes: anime.format === "MOVIE" ? undefined : (anime.episodes ?? undefined),
    productionCompany: anime.studios.nodes.map((s) => ({ "@type": "Organization", name: s.name })),
  };

  return (
    <div className="flex flex-col gap-12">
      <JsonLd data={jsonLd} />
      <MediaHero
        title={title}
        subtitle={anime.title.native && title !== anime.title.native ? anime.title.native : null}
        backdrop={anime.bannerImage}
        poster={anime.coverImage.extraLarge}
        // AniList scores 0-100; MediaHero expects a 0-10 scale.
        rating={anime.averageScore ? anime.averageScore / 10 : null}
        meta={[
          anime.seasonYear ? String(anime.seasonYear) : null,
          anime.season,
          anime.episodes ? `${anime.episodes} eps` : null,
          anime.format,
          anime.status?.replace(/_/g, " "),
          studios || null,
        ]}
        genres={anime.genres ?? []}
        overview={overview}
        action={
          <>
            <AddToWatchlistButton item={cardItem} />
            {/* AniList trailers can also be on Dailymotion; only YouTube is embedded. */}
            {anime.trailer?.site === "youtube" && (
              <TrailerButton videoKey={anime.trailer.id} title={title} type="anime" />
            )}
          </>
        }
      />

      {tracksEpisodes && (
        <EpisodeProgress
          type="anime"
          id={anime.id}
          title={title}
          posterUrl={anime.coverImage.extraLarge}
          guide={animeGuide(anime)}
        />
      )}

      <AnimeStreamingLinks links={anime.externalLinks ?? []} />

      {characters.length > 0 && (
        <DetailSection title="Characters">
          <PersonRail people={characters} />
        </DetailSection>
      )}

      {related.length > 0 && (
        <DetailSection title="Related">
          <MediaGrid items={related} />
        </DetailSection>
      )}
    </div>
  );
}
