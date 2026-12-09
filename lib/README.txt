Three.js r128 (0.128.0)

FFS loads only ./lib/three.min.js. When the file is absent or fails to load,
calculations and the 2D drawing remain available, and the 3D panel shows a status.
The vendored dependency is under the MIT license (see LICENSE).
