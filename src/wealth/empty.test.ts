import { expect, it } from "vitest";
import references from "./empty-templates.json";
import { recognizedEmpty } from "./empty";
it("requires a slot-specific visual placeholder, not darkness, a name or low contrast", () => {
  const ref=references[0]!;
  const image={ width:1920, height:ref.height, data:new Uint8Array(1920*ref.height*4) };
  expect(recognizedEmpty(image,ref.slot,40,193)).toBe(false);
  const pixels=Uint8Array.from(atob(ref.data), c=>c.charCodeAt(0));
  let index=0; const scale=ref.height/1440;
  for(let y=8;y<84;y+=4) for(let x=8;x<84;x+=4) {
    const offset=((193+Math.round(y*scale))*image.width+40+Math.round(x*scale))*4;
    for(let c=0;c<3;c++) image.data[offset+c]=pixels[index++]!;
  }
  expect(recognizedEmpty(image,ref.slot,40,193)).toBe(true);
  expect(recognizedEmpty(image,"not-a-fixed-slot",40,193)).toBe(false);
  image.data.fill(25);
  expect(recognizedEmpty(image,ref.slot,40,193)).toBe(false);
});
