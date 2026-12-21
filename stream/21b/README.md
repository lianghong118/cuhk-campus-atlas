# Campus close views · 21B

Open the [3D campus](https://lianghong118.github.io/cuhk-campus-atlas/?atlas=1&layer=3d&camera=11) and use the present-day camera menu. The new scenes depict exterior details. Dimensions, access points, cliff profiles, furnishings and vegetation include visual estimates. They do not establish current access, indoor routes or the appearance of a building in a particular year.

| Cameras | Location |
| --- | --- |
| 11–13 | U11 · Chan Chun Ha Hostel, 10/F bridge and lower entrance |
| 14–15 | C12 · Chung Chi Tang steps and dining terrace |
| 16–17 | H40A · Fok Ying Tung Remote Sensing Science Building |
| 18 | C31 · Wen Lin Tang |
| 19 | U3 · T.C. Cheng Building |
| 20 | U2 · Wu Chung Library |
| 21 | C11 · Elisabeth Luce Moore Library |
| 22–24 | Material checks at H40, E10 and WS2 |

The terrain patch identifies original vertices by exact east, south and elevation coordinates. It applies to both campus surface grids and the fallback zones. The original building meshes, UVs and image files remain in their existing packages. The new site packs carry complete indexed triangles, linear roughness and sRGB vertex colours. The viewer adds procedural lighting, sky reflections and six original diffuse maps. It approximates the offline renderer’s glass, indirect light, bump and weathering. Four shared canopy meshes are instanced at 163 sites within 48 metres of the perspective camera. Existing trees remain available at a distance and during loading.

Ground and building data © Hong Kong Lands Department. Road geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. Surface maps from [Poly Haven](https://polyhaven.com/license) are CC0. They comprise [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Rock Face 03](https://polyhaven.com/a/rock_face_03), [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007), [Dirty Concrete](https://polyhaven.com/a/dirty_concrete), [Rough Plaster 03](https://polyhaven.com/a/rough_plaster_03) and [Bark Brown 02](https://polyhaven.com/a/bark_brown_02).

Visual references include [Isaac Wong’s 2006 bridge view](https://commons.wikimedia.org/wiki/File:Chan_Chun_Ha_Hostel.JPG) (CC BY-SA 2.5), [CUHK’s Chung Chi Tang photograph](https://www.cuhk.edu.hk/english/images/campus/photos/large/buildings/59.jpg), [the library entrance](https://www.cuhk.edu.hk/english/images/campus/photos/large/buildings/58.jpg) and [Chung Chi College’s Wen Lin Tang photograph](https://www.ccc.cuhk.edu.hk/attachment/upload/files/Student%20Development/Hostels/wlt.jpg). These photographs are not included in the assets.

Run `node tools/21b.test.cjs` and `node tools/site-detail.test.cjs` from the repository root to verify the public packs.
