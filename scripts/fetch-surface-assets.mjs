// Local, reproducible CC0 surface maps. No third-party requests during gameplay.
import { mkdir, writeFile } from "node:fs/promises";
const destination = new URL("../public/textures/", import.meta.url);
await mkdir(destination, { recursive: true });
for (const asset of ["asphalt_02", "painted_plaster_wall"]) {
  const response = await fetch(`https://api.polyhaven.com/files/${asset}`);
  if (!response.ok) throw new Error(`${asset}: ${response.status}`);
  const files = await response.json();
  await Promise.all(["Diffuse", "nor_gl", "Rough"].map(async (channel) => {
    const file = files[channel]["1k"].jpg;
    const image = await fetch(file.url);
    if (!image.ok) throw new Error(`${file.url}: ${image.status}`);
    const bytes = new Uint8Array(await image.arrayBuffer());
    if (bytes.length !== file.size) throw new Error(`Incomplete texture: ${file.url}`);
    const name = `${asset}-${channel}.jpg`;
    await writeFile(new URL(name, destination), bytes);
    console.log(`${name}: ${bytes.length} bytes`);
  }));
}
