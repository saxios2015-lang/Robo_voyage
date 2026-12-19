// Packs the Quaternius CC0 character kits into small web-ready GLBs under
// public/models/characters/. Run once after downloading the free [Standard] zips:
//
//   Universal Base Characters        https://quaternius.com/packs/universalbasecharacters.html
//   Modular Character Outfits Fantasy https://quaternius.com/packs/modularcharacteroutfitsfantasy.html
//   Universal Animation Library 1+2  https://quaternius.com/packs/universalanimationlibrary.html
//
//   npm i --no-save @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 sharp
//   node scripts/build-characters.mjs <folder with the unzipped kits>
//
// All of these kits are CC0 1.0 (public domain). See public/models/characters/LICENSE.md.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
const OUT = path.resolve('public/models/characters');
fs.mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const find = (re) => {
  const hits = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (re.test(p)) hits.push(p);
    }
  };
  walk(SRC);
  if (!hits.length) throw new Error(`not found: ${re}`);
  return hits[0];
};

async function pack(src, out, size = 1024) {
  // Some kit files name textures that ship under a slightly different name.
  const dir = path.dirname(src);
  const json = JSON.parse(fs.readFileSync(src, 'utf8'));
  const resources = {};
  for (const r of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (!r.uri) continue;
    let f = path.join(dir, decodeURIComponent(r.uri));
    if (!fs.existsSync(f)) f = f.replace(/_png\.png$/, '.png');
    resources[r.uri] = new Uint8Array(fs.readFileSync(f));
  }
  const doc = await io.readJSON({ json, resources });
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 88 }),
  );
  await io.write(path.join(OUT, out), doc);
  console.log(out, (fs.statSync(path.join(OUT, out)).size / 1024).toFixed(0), 'KB');
}

// Bodies (the base mesh includes eyes and eyebrows).
await pack(find(/Godot - UE\/Superhero_Male_FullBody\.gltf$/), 'body_male.glb');
await pack(find(/Godot - UE\/Superhero_Female_FullBody\.gltf$/), 'body_female.glb');
// Outfits, skinned to the same skeleton.
for (const o of ['Male_Peasant', 'Female_Peasant']) {
  await pack(find(new RegExp(`Outfits/${o}\\.gltf$`)), `outfit_${o.toLowerCase()}.glb`);
}
// Hair, rigged to the head bone.
for (const h of ['Hair_SimpleParted', 'Hair_Beard', 'Hair_Long', 'Hair_Buns', 'Hair_Buzzed']) {
  await pack(find(new RegExp(`Rigged to Head Bone/glTF[^/]*/${h}\\.gltf$`)), `${h.toLowerCase()}.glb`, 512);
}
// Alternate skin tones, swapped in at runtime.
for (const [re, out] of [
  [/Textures\/T_Superhero_Male_Ligh\.png$/, 'skin_male_light.webp'],
  [/Godot - UE\/T_Superhero_Male_Dark\.png$/, 'skin_male_dark.webp'],
  [/Textures\/T_Superhero_Female_Light_BaseColor\.png$/, 'skin_female_light.webp'],
  [/Godot - UE\/T_Superhero_Female_Dark_BaseColor\.png$/, 'skin_female_dark.webp'],
]) {
  await sharp(find(re)).resize(1024, 1024).webp({ quality: 82 }).toFile(path.join(OUT, out));
}

// Animations: keep only the clips the game uses, drop the mannequin mesh, and keep
// only bone rotations (plus the pelvis height, scaled to the base characters) so the
// clips fit any body.
const KEEP = {
  UAL1: ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sitting_Idle_Loop', 'Idle_Talking_Loop', 'Fixing_Kneeling', 'Crouch_Idle_Loop', 'PickUp_Table', 'Interact', 'Sitting_Talking_Loop'],
  UAL2: ['Farm_Harvest', 'TreeChopping_Loop', 'OverhandThrow', 'Idle_FoldArms_Loop', 'Idle_Rail_Loop', 'Chest_Open', 'Yes', 'Idle_No_Loop'],
};
const PELVIS_SCALE = 0.9491 / 0.9167; // superhero pelvis height / mannequin pelvis height
const anim = await io.read(find(/UAL1_Standard\.glb$/));
const ual2 = await io.read(find(/UAL2_Standard\.glb$/));
// Copy UAL2 clips across by bone name.
{
  const byName = new Map(anim.getRoot().listNodes().map((n) => [n.getName(), n]));
  const buf = anim.getRoot().listBuffers()[0];
  for (const a of ual2.getRoot().listAnimations()) {
    if (!KEEP.UAL2.includes(a.getName())) continue;
    const na = anim.createAnimation(a.getName());
    for (const ch of a.listChannels()) {
      const s = ch.getSampler();
      const cp = (acc) => anim.createAccessor().setType(acc.getType()).setArray(acc.getArray().slice()).setBuffer(buf);
      const ns = anim.createAnimationSampler().setInput(cp(s.getInput())).setOutput(cp(s.getOutput())).setInterpolation(s.getInterpolation());
      na.addSampler(ns).addChannel(anim.createAnimationChannel().setTargetNode(byName.get(ch.getTargetNode().getName())).setTargetPath(ch.getTargetPath()).setSampler(ns));
    }
  }
}
for (const a of anim.getRoot().listAnimations()) {
  if (![...KEEP.UAL1, ...KEEP.UAL2].includes(a.getName())) { a.dispose(); continue; }
  for (const ch of a.listChannels()) {
    const bone = ch.getTargetNode().getName();
    const p = ch.getTargetPath();
    if (p === 'scale' || (p === 'translation' && bone !== 'pelvis')) { ch.getSampler().dispose(); ch.dispose(); continue; }
    if (p === 'translation') {
      const out = ch.getSampler().getOutput();
      const arr = out.getArray().slice();
      for (let i = 0; i < arr.length; i++) arr[i] *= PELVIS_SCALE;
      out.setArray(arr);
    }
  }
}
for (const m of anim.getRoot().listMeshes()) m.dispose();
for (const n of anim.getRoot().listNodes()) n.setMesh(null).setSkin(null);
for (const s of anim.getRoot().listSkins()) s.dispose();
await anim.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true }), dedup());
// Dropped clips leave orphaned keyframe data behind; clear it out.
const live = (s) => s.listParents().some((x) => x.propertyType === 'Animation');
const orphan = (a) => !a.listParents().some((x) => x.propertyType === 'AnimationSampler' && live(x));
for (const a of anim.getRoot().listAccessors()) if (orphan(a)) a.dispose();
await io.write(path.join(OUT, 'anims.glb'), anim);
console.log('anims.glb', (fs.statSync(path.join(OUT, 'anims.glb')).size / 1024).toFixed(0), 'KB');
