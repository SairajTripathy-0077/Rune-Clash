# Making the two mages

Concept image -> 3D model -> Mixamo (skeleton and animations) -> Blender script -> `public/models/<mage>.glb`.
The two mages are called `player` and `rival`.

## Read this first: Meshy's free plan has no colour

Meshy's help centre ([free plan article](https://help.meshy.ai/en/articles/15696428-what-is-included-on-the-free-plan),
checked December 2026) says free accounts **cannot download textured models**. The 10 monthly downloads are
untextured Meshy 6 Lite models only. So do not spend them on the mages. Use **TRELLIS.2** instead: a free
Microsoft image-to-3D demo that downloads a textured GLB. Its code and model are released under the
[MIT licence](https://github.com/microsoft/TRELLIS.2).

## You need

- A free [Hugging Face](https://huggingface.co) account (for TRELLIS.2).
- A free Adobe account (for Mixamo).
- Any free image generator (the Gemini or ChatGPT free tiers work).
- [Blender](https://www.blender.org/download/), free, version 4.2 or newer. You never have to open its window.

## Step 1: concept image

Paste into the image generator. Make several and keep the best.

**Player**

```
Full-body character design of an original young battle mage, stylized anime 3D game look, front view, standing straight in an A-pose with arms angled down away from the body, both hands empty and open with fingers slightly apart, legs straight and clearly separated with a visible gap. Midnight-blue split-front coat ending above the knee, gold trim, small red accents, fitted dark trousers, sturdy boots. Crooked wide-brimmed pointed hat, bold chunky hair in solid clumps. Flat simple colours, even lighting, no shadows on the character, no staff, no weapon, no loose thin strands, no floor-length robe. Plain white background, single character, whole body in frame from hat tip to boot soles, no text.
```

**Rival**

```
Full-body character design of an original rival sorcerer, stylized anime 3D game look, front view, standing straight in an A-pose with arms angled down away from the body, both hands empty and open with fingers slightly apart, legs straight and clearly separated with a visible gap. Wine-red split-front coat ending above the knee, silver trim, teal accents, fitted charcoal trousers, pointed boots. Tall hood with two curved horns, very high stiff collar, narrow sharp shoulders, a silhouette tall and angular. Flat simple colours, even lighting, no shadows on the character, no staff, no weapon, no loose thin strands, no floor-length robe. Plain white background, single character, whole body in frame from horn tips to boot soles, no text.
```

**Text-only prompts** (only if a tool makes 3D straight from text, such as Meshy text-to-3D; Meshy results will be grey on the free plan):

- Player: `Original anime-style young battle mage, A-pose, empty open hands with fingers apart, legs separated, midnight-blue split coat above the knee, gold trim, red accents, crooked wide-brimmed pointed hat, chunky hair, flat colours, no staff, no long robe, no baked shadows`
- Rival: `Original anime-style rival sorcerer, A-pose, empty open hands with fingers apart, legs separated, wine-red split coat above the knee, silver trim, teal accents, tall horned hood, high stiff collar, angular silhouette, flat colours, no staff, no long robe, no baked shadows`

## Step 2: 3D model (TRELLIS.2)

1. Open <https://huggingface.co/spaces/microsoft/TRELLIS.2> and sign in.
2. Upload your concept image.
3. Set Resolution **1024**, Decimation Target **100000** (its lowest), Texture Size **2048**.
4. Press **Generate GLB** (or the generate button shown), wait, then turn the preview around.
5. Run the checklist below. If it passes, press **Download GLB**.
6. Save it as `art/source/player/model.glb` (or `art/source/rival/model.glb`).

Free accounts get only a few GPU minutes a day. If it says the quota is used up, come back tomorrow.
The page may have changed since this was written.

### Pass / fail checklist (check before every download)

Rotate the preview and look from the front, **back**, both sides and above. Every line must pass.

- [ ] Back is finished: coat, hood or hat and hair make sense, no smeared or blank patches.
- [ ] Two arms, clearly away from the body (not fused to the coat).
- [ ] Two legs with a gap between them all the way up to the coat.
- [ ] Hands are empty, with fingers that are not one solid lump.
- [ ] No staff, no floating pieces, no floor or base plate.
- [ ] Coat ends above the knee.
- [ ] Face looks good up close.
- [ ] Colours are flat and clean, no dark baked-in shadows.
- [ ] The two mages look different even as black silhouettes.

If you ever do use a Meshy download, run this list first: there are only 10 a month.

## Step 3: prepare the upload

In a terminal, from the project folder:

```
blender --background --python art/build_mage.py -- player --prep
```

This makes `upload.fbx` (lighter, 1.9 m tall) and `texture.png` next to your model.

If Windows says `blender` is not recognised, use the full path, for example
`& "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --python art/build_mage.py -- player --prep`

## Step 4: Mixamo

Adobe's pages could not be opened when this was written, so button names and places may differ slightly.

1. Open <https://www.mixamo.com> and sign in.
2. Press **Upload Character** (usually on the right) and pick `art/source/player/upload.fbx`.
3. If asked, rotate until the character faces you.
4. Drag the markers onto the **chin, both wrists, both elbows, both knees and groin**. Keep "Use Symmetry" on. Choose the skeleton with fingers if offered ("Standard Skeleton"). Press **Next** and wait.
5. Check the preview moves properly. If an arm drags the coat badly, redo the markers or go back to step 2 above.
6. **Character file first**, before choosing any animation: press **Download** and choose
   Format **FBX Binary (.fbx)**, Skin **With Skin**, Frames per Second **30**. Save as `character.fbx`.
7. Open the **Animations** tab. For each row below, search, click a result to preview it, then **Download** with
   Format **FBX Binary (.fbx)**, Skin **Without Skin**, Frames per Second **30**, Keyframe Reduction **none**.
   Tick **In Place** if the box appears.

| Save as | Search words to try | Pick one that |
|---|---|---|
| `idle.fbx` | `idle`, `fighting idle`, `breathing idle` | stands alert and loops smoothly |
| `cast.fbx` | `casting spell`, `magic cast`, `standing 1H magic` | raises a hand forward and can be held |
| `strike.fbx` | `magic attack`, `throw`, `punch` | thrusts the arm forward once |
| `ward.fbx` | `block`, `magic block`, `defend` | holds arms up in front |
| `hit.fbx` | `hit reaction`, `head hit`, `impact` | flinches and recovers quickly |
| `defeat.fbx` | `death`, `falling back`, `defeated` | ends on the ground or knees |

Keep the same character selected for all six. Do the same for `rival`; using different animations for the rival makes it feel like another person.

## Step 5: files and build

```
art/source/player/   model.glb  upload.fbx  texture.png  character.fbx  idle.fbx  cast.fbx  strike.fbx  ward.fbx  hit.fbx  defeat.fbx
art/source/rival/    (the same)
```

```
blender --background --python art/build_mage.py -- player
blender --background --python art/build_mage.py -- rival
```

Success ends with `DONE: ...player.glb`. A problem ends with `ERROR:` and says which file to fix.
The script has **not yet been run in Blender**, so if it stops with a long error, copy the whole output back to Claude.

## Credits

Keep a note of what made each model. TRELLIS.2 is MIT licensed. Mixamo is Adobe's free service.
If any Meshy free-plan model ships in the game, its CC BY 4.0 licence requires visible credit, for example:
`3D model generated with Meshy (meshy.ai), licensed CC BY 4.0`.
