import type { CSSProperties } from 'react';

const tiles: Record<string,[number,number]> = {earth:[0,0],moon:[1,0],mars:[2,0],jupiter:[3,0],
  saturn:[0,1],neptune:[1,1],uranus:[1,1],venus:[2,1],m31:[3,1],m33:[3,1],m87:[3,1]};
export function BodyArt({id,size}: {id: string; size?: number}) {
  const tile = tiles[id];
  const style: CSSProperties = {
    width:size,height:size,
    backgroundPosition: tile ? (tile[0] * 100 / 3) + '% ' + (tile[1] * 100) + '%' : undefined,
  };
  return <span aria-hidden="true" className={'body-art body-art--' + id + (tile ? ' body-art--atlas' : ' body-art--star')} style={style} />;
}
