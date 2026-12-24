import { useRef } from 'react';

import { type ArtistScan } from '/@/renderer/features/discography/hooks/use-artist-scan';
import { ArtistMatchPanel } from '/@/renderer/features/lbbot/components/artist-match-panel';
import { isNavidromeArtistId } from '/@/renderer/features/lbbot/utils/artist-override';
import { PageBox, useCloseWithPage } from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';

interface ArtistMatchBoxProps {
    /** The box stands above what it is about (the artist page's albums), so its gap is under it. */
    above?: boolean;
    artistMbid?: null | string;
    artistName: string;
    ndId: string;
    scan: Pick<ArtistScan, 'indexArtist'>;
    /** Navidrome's own MBID tag, which `artistMbid` (the effective one) may differ from. */
    tagMbid?: null | string;
}

/**
 * The MusicBrainz match of one library artist, which Fix match opens and closes: on the artist page
 * and on the discography page. It closes with its page, so one left open here is not open there.
 */
export const ArtistMatchBox = ({
    above,
    artistMbid,
    artistName,
    ndId,
    scan,
    tagMbid,
}: ArtistMatchBoxProps) => {
    const key = pageBoxKey('artistMatch', ndId);
    const searchRef = useRef<HTMLInputElement>(null);
    useCloseWithPage(key);
    // An artist of the library's only: lb-bot takes no override for an `mb:` page.
    if (!isNavidromeArtistId(ndId)) return null;
    return (
        <PageBox
            above={above}
            boxKey={key}
            focusFirst={searchRef}
            key={key}
            title={`MusicBrainz match for ${artistName}`}
        >
            <ArtistMatchPanel
                currentMbid={artistMbid}
                indexArtist={scan.indexArtist}
                name={artistName}
                ndId={ndId}
                onDone={() => pageBoxes.close(key)}
                searchRef={searchRef}
                tagMbid={tagMbid}
            />
        </PageBox>
    );
};
