Mavala 3D model (optional drop-in)
==================================

Source: https://sketchfab.com/3d-models/mavala-maratha-warrior-work-in-progress-6ec9b63461534ab180b47a1ac099b725
Author: 37omkar (https://sketchfab.com/lonewolf37)
License: Creative Commons Attribution 4.0 (CC BY 4.0)
https://creativecommons.org/licenses/by/4.0/

To use the real Mavala model in the game:
1. Download the model from Sketchfab in GLB format (single .glb file with embedded textures).
2. Save it here as: assets/mavala.glb
3. Run: npm run embed-model
   (This writes assets/mavala-data.js so the model also loads when index.html is opened
   directly from disk; when the game is hosted, assets/mavala.glb is loaded directly.)
4. Rebuild if needed (npm run build) and refresh index.html.

Attribution: The game shows "Mavala 3D model by 37omkar (CC BY 4.0)" in Settings
when the model is loaded. Please keep this credit if you redistribute the project.

If no GLB is present, the game automatically uses its detailed original procedural Mavala warrior avatars (look-alike inspired by period Maratha sculpture).
