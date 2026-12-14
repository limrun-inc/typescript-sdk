// The prepared laptop the 3D view draws around a Windows guest: "Laptop" by keskin, CC BY 4.0
// (https://sketchfab.com/3d-models/laptop-f40e8dab87e34b1194d0a183f337961c), made by
// scripts/prepare-laptop-model.mjs. The default entry imports this module only when a viewer picks
// 3D, so the model stays out of the 2D stream's first load.
import laptopModel from './assets/laptop.glb?url';

export default laptopModel;
