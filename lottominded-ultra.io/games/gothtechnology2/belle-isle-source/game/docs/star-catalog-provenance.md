# Belle Isle astronomical star catalogue and independent references

## Reproducible data

`src/belle/data/nakedEyeStars.json` contains 8,920 stars selected from HYG v4.1. The selection excludes the Sun and retains every catalogue entry with apparent visual magnitude at most 6.5. It retains the supplied coordinates, visual magnitudes, B−V colour indices and proper motions at their source numeric precision.

- Author/source: Astronexus, [HYG Database](https://github.com/astronexus/HYG-Database).
- Pinned revision: `c7f7f883fe678cc7680169a50ccd7dcc49b060ce`.
- Pinned source: `hyg/CURRENT/hygdata_v41.csv`.
- Source bytes: `33932548`.
- Source SHA-256: `d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd`.
- Source Git blob SHA-1: `ba2dec4eb0f6768914c7fc1051258100214ddf84`.
- License: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); retain attribution, the license link, and the modification notice when distributing this selected catalogue. The author's license text is included in `src/belle/data/HYG-LICENSE.txt`; the original README remains linked at the pinned revision.
- Modifications: magnitude selection, Sun exclusion, compact field representation and estimated linear-sRGB colours. This is a derived data subset, not an unchanged upstream catalogue.

The upstream repository is archived and its README points to Codeberg for subsequent releases. This implementation deliberately pins the identified HYG v4.1 revision for reproducibility; it does not claim to use the latest HYG release. The pinned README mentions an obsolete filename; the downloaded file name above is the actual file in that revision.

Rebuild with Python's standard library only:

```sh
python scripts/build-star-catalog.py
```

For an already downloaded copy, use `--source /path/to/hygdata_v41.csv`. The builder verifies the exact byte size and SHA-256 before parsing. The output has no build timestamp, so the same source and Python floating-point implementation regenerate the same bytes. Cross-platform libm differences can change the final bits of estimated RGB values; catalogue astrometry and photometry remain unchanged.

## Row format and brightness

Each star row contains:

| Index | Meaning | Units |
| --- | --- | --- |
| 0 | HYG identifier | integer |
| 1 | Right ascension, J2000 epoch/equinox | hours |
| 2 | Declination, J2000 epoch/equinox | degrees |
| 3 | Apparent visual magnitude | magnitude |
| 4 | B−V colour index, or null | magnitude difference |
| 5 | Proper motion in RA, including cos(declination) | milliarcseconds/Julian year |
| 6 | Proper motion in declination | milliarcseconds/Julian year |
| 7–9 | Estimated linear-sRGB colour | unit linear luminance |

The metadata includes the 21 reference stars used to identify Orion, the Big Dipper, Cassiopeia, Polaris and Sirius. The selected source has no missing proper motion and 40 stars without B−V. Missing colour is represented as neutral linear RGB `(1, 1, 1)`; it is not treated as a measured temperature.

Keep the apparent-magnitude flux relation `10 ** (-0.4 * magnitude)` independent of colour. RGB values have unit luminance according to the sRGB luminance coefficients, so colour does not change the visual-magnitude ordering. HDR channels above 1 are intentional. Normalizing colours by their largest channel would alter that relationship. Point-sprite diameter and exposure are separate display choices and must not accidentally apply a second flux scaling through sprite area.

The source positions already refer to epoch J2000.0. Do not apply the original Hipparcos J1991.25-to-J2000 proper-motion interval a second time. For proper motion, use a tangent vector on the unit sphere, with RA motion along `(-sin(ra), cos(ra), 0)` and declination motion along `(-cos(ra)*sin(dec), -sin(ra)*sin(dec), cos(dec))`. This avoids dividing by cos(declination) close to the poles. The Hipparcos RA convention is documented by [NASA HEASARC](https://heasarc.gsfc.nasa.gov/W3Browse/star-catalog/hipparcos.html#pm_ra).

## Colour approximation

The exporter estimates a blackbody temperature from B−V using [Ballesteros (2012), equation 14](https://arxiv.org/pdf/1201.1809). It integrates the Planck spectrum from 360 to 830 nm at 5 nm intervals against the CIE 1931 matching-function approximation in [Wyman, Sloan and Shirley (2013), equation 4 and table 1](https://jcgt.org/published/0002/02/01/paper.pdf). Finally, it applies the [W3C XYZ-to-linear-sRGB matrix](https://www.w3.org/TR/css-color-4/#color-conversion-code), clips negative channels and renormalizes linear luminance.

This is a reproducible colour approximation for a game. It does not reconstruct detailed spectra or measure actual stellar effective temperatures; observed B−V can also include interstellar reddening. The output stays linear and must not be passed through a second sRGB-to-linear conversion. All spectral integration happens in the exporter, not during gameplay.

## Independent astronomical reference cases

`src/belle/fixtures/astronomy/usno-star-reference-cases.json` selects ten stars from each of two actual U.S. Naval Observatory API responses. Complete responses are preserved alongside it. The observer is explicitly defined as latitude `42.3400` degrees, east-positive longitude `-82.9850` degrees; this is a reference-test location, not an inferred map origin.

| Case | UT1 instant | Detroit civil-time description |
| --- | --- | --- |
| Winter | 2026-12-12 05:00:00 | December 12 midnight EST, treating UTC as UT1 for the test |
| Spring | 2026-03-21 04:00:00 | March 21 midnight EDT, treating UTC as UT1 for the test |

Sources:

- [USNO winter celestial navigation response](https://aa.usno.navy.mil/api/celnav?date=2026-12-12&time=05:00:00&coords=42.3400,-82.9850).
- [USNO spring celestial navigation response](https://aa.usno.navy.mil/api/celnav?date=2026-03-21&time=04:00:00&coords=42.3400,-82.9850).
- [USNO winter sidereal-time response](https://aa.usno.navy.mil/api/siderealtime?date=2026-12-12&time=05:00:00&coords=42.3400,-82.9850&reps=1&intv_mag=1&intv_unit=seconds).
- [API parameter and output definitions](https://aa.usno.navy.mil/data/api).

The `hc` altitudes are the API's computed geometric altitudes, without the separately supplied refraction corrections. Azimuth increases clockwise from true north. The sidereal response gives GMST `10:23:39.4868`, LMST `04:51:43.0868`, and GAST `10:23:40.0740` for the winter instant. Mean-place coordinates should be paired with GMST, not GAST.

An independent Python calculation with IAU 1976 precession, tangent proper motion and conventional GMST was compared with the 20 USNO star directions; its maximum separation was 0.00795459 degrees. This demonstrates that a 0.02-degree angular tolerance is appropriate for these current-date fixtures when annual aberration and nutation are not modelled. It is not a test of the game's code and does not certify arbitrary epochs. Compare unit-vector angular separation, rather than separate azimuth error, because azimuth is ill-conditioned near the zenith and wraps at north.

## Coordinate and atmosphere checks

For this game's east/up/south axes, with latitude `phi`, local sidereal angle `theta` and an equatorial vector, the horizontal rotation matrix rows are:

```text
(-sin(theta),                cos(theta),               0)
( cos(phi)*cos(theta),       cos(phi)*sin(theta),       sin(phi))
( sin(phi)*cos(theta),       sin(phi)*sin(theta),      -cos(phi))
```

This is an algebraic matrix listing, not an image. Apply precession before this matrix. Longitude is east-positive, so Detroit's negative longitude is added to GMST. At latitude 0 and LST 0: RA 0/Dec 0 is zenith; RA 6h/Dec 0 is east; RA 18h/Dec 0 is west. The north celestial pole is `(0, sin(phi), -cos(phi))`. Polaris is close to that pole but is not exactly at it. These checks detect mirrored azimuth, swapped axes and wrong sidereal rotation direction.

Useful primary references are [USNO approximate sidereal time](https://aa.usno.navy.mil/faq/GAST), [USNO altitude/azimuth conversion](https://aa.usno.navy.mil/faq/alt_az), and the [IAU SOFA astrometry cookbooks](https://www.iausofa.org/cookbooks). Keep UTC instants independent of display time zones and accelerated simulation time; a browser's local clock should not determine an explicit game date.

[NASA's explanation of stellar scintillation](https://starchild.gsfc.nasa.gov/docs/StarChild/questions/question26.html) confirms that twinkling becomes stronger toward the horizon because the line of sight crosses more atmosphere. Use low-amplitude intensity variation, not random positional jitter; extinction should also make low-altitude stars dimmer. Suppress below-horizon stars and obscure them with actual clouds/terrain/buildings. A depth test supplies scene occlusion; it does not reduce vertex-shader work or establish a frame-rate result.
