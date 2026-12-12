#!/usr/bin/env python3
"""Rebuild a deterministic naked-eye HYG v4.1 subset with no third-party deps.

Dataset: HYG by Astronexus, CC BY-SA 4.0. Source is SHA-256 verified.
The generated subset, coordinate selection and colour additions are identified
as modifications; retain the catalogue's attribution and share-alike notice.

Colour equations are independently implemented from Ballesteros (2012), Eq. 14,
Wyman/Sloan/Shirley (2013), Eq. 4/Table 1, and the W3C XYZ-to-linear-sRGB matrix.
They approximate observed B-V colours as blackbody spectra; they are not
measurements of stellar effective temperatures or complete stellar spectra.
"""

import argparse
import csv
import functools
import hashlib
import io
import json
import math
from pathlib import Path
import urllib.request

COMMIT = "c7f7f883fe678cc7680169a50ccd7dcc49b060ce"
SOURCE_PATH = "hyg/CURRENT/hygdata_v41.csv"
SOURCE_URL = f"https://raw.githubusercontent.com/astronexus/HYG-Database/{COMMIT}/{SOURCE_PATH}"
SOURCE_SHA256 = "d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd"
SOURCE_BYTES = 33932548
MAGNITUDE_LIMIT = 6.5
FIELDS = ["hygId", "raHoursJ2000", "decDegreesJ2000", "visualMagnitude", "bMinusV", "pmRAcosDecMasYr", "pmDecMasYr", "linearR", "linearG", "linearB"]
REFERENCE_HIPS = {746, 3179, 4427, 6686, 8886, 11767, 24436, 25336, 25930,
                  26311, 26727, 27366, 27989, 32349, 53910, 54061, 58001,
                  59774, 62956, 65378, 67301}
REFERENCES = {
    "catalog": f"https://github.com/astronexus/HYG-Database/blob/{COMMIT}/hyg/README.md",
    "license": "https://creativecommons.org/licenses/by-sa/4.0/",
    "colourTemperature": "https://arxiv.org/pdf/1201.1809",
    "colourMatching": "https://jcgt.org/published/0002/02/01/paper.pdf",
    "linearSrgb": "https://www.w3.org/TR/css-color-4/#color-conversion-code",
}

# Equation 4 / Table 1 coefficients: amplitude, centre nm, left/right scale.
MATCHING_COEFFICIENTS = (
    ((0.362, 442.0, 0.0624, 0.0374), (1.056, 599.8, 0.0264, 0.0323), (-0.065, 501.1, 0.0490, 0.0382)),
    ((0.821, 568.8, 0.0213, 0.0247), (0.286, 530.9, 0.0613, 0.0322)),
    ((1.217, 437.0, 0.0845, 0.0278), (0.681, 459.0, 0.0385, 0.0725)),
)
XYZ_TO_RGB = (
    (12831 / 3959, -329 / 214, -1974 / 3959),
    (-851781 / 878810, 1648619 / 878810, 36519 / 878810),
    (705 / 12673, -2585 / 12673, 705 / 667),
)
RGB_LUMINANCE = (87098 / 409605, 175762 / 245763, 12673 / 175545)


def matching(wavelength, terms):
    return sum(amplitude * math.exp(-0.5 * ((wavelength - centre) *
               (left if wavelength < centre else right)) ** 2)
               for amplitude, centre, left, right in terms)


# Numerical quadrature is build-time only, 360--830 nm in 5 nm steps.
SPECTRAL_SAMPLES = tuple(
    (wavelength * 1e-9, tuple(matching(wavelength, terms) for terms in MATCHING_COEFFICIENTS),
     0.5 if wavelength in (360, 830) else 1.0)
    for wavelength in range(360, 831, 5)
)


@functools.lru_cache(maxsize=None)
def linear_rgb(b_minus_v):
    if b_minus_v is None:
        return (1.0, 1.0, 1.0)
    temperature = 4600 * (1 / (0.92 * b_minus_v + 1.7) + 1 / (0.92 * b_minus_v + 0.62))
    if not math.isfinite(temperature) or temperature <= 0:
        raise ValueError(f"Invalid B-V temperature: {b_minus_v}")
    xyz = [0.0, 0.0, 0.0]
    # 2hc^2 is a common scale and cancels on chromaticity normalization.
    # hc/k is computed from exact SI constants, rather than a rounded fit.
    second_radiation_constant = 6.62607015e-34 * 299792458 / 1.380649e-23
    for wavelength, cmf, weight in SPECTRAL_SAMPLES:
        radiance = weight / (wavelength ** 5 * math.expm1(second_radiation_constant / (wavelength * temperature)))
        for i in range(3):
            xyz[i] += radiance * cmf[i]
    xyz = [value / xyz[1] for value in xyz]
    rgb = [max(0.0, sum(a * b for a, b in zip(row, xyz))) for row in XYZ_TO_RGB]
    luminance = sum(a * b for a, b in zip(RGB_LUMINANCE, rgb))
    # Do not normalize by maximum channel: doing so changes V-magnitude
    # ordering across colours. Linear HDR channels > 1 are intentional.
    return tuple(value / luminance for value in rgb)


def parse_optional(text):
    return float(text) if text.strip() else None


def build(source):
    digest = hashlib.sha256(source).hexdigest()
    if digest != SOURCE_SHA256 or len(source) != SOURCE_BYTES:
        raise ValueError(f"Pinned HYG source mismatch: bytes={len(source)} sha256={digest}")
    stars = []
    reference_stars = {}
    missing_pm_ra = missing_pm_dec = missing_colour = 0
    for row in csv.DictReader(io.StringIO(source.decode("utf-8"))):
        if row["id"] == "0":
            continue  # The source's row 0 is the Sun, not a stellar sprite.
        magnitude = parse_optional(row["mag"])
        if magnitude is None or magnitude > MAGNITUDE_LIMIT:
            continue
        ra, dec = float(row["ra"]), float(row["dec"])
        if not all(math.isfinite(value) for value in (ra, dec, magnitude)) or not 0 <= ra < 24 or not -90 <= dec <= 90:
            raise ValueError(f"Invalid catalogue row {row['id']}")
        bv = parse_optional(row["ci"])
        pm_ra = parse_optional(row["pmra"])
        pm_dec = parse_optional(row["pmdec"])
        missing_colour += bv is None
        missing_pm_ra += pm_ra is None
        missing_pm_dec += pm_dec is None
        if any(value is not None and not math.isfinite(value) for value in (bv, pm_ra, pm_dec)):
            raise ValueError(f"Nonfinite colour or proper motion for {row['id']}")
        # The selected pinned catalogue has no missing proper motions. Fail
        # explicitly if the expected invariant changes instead of inventing 0.
        if pm_ra is None or pm_dec is None:
            raise ValueError(f"Missing proper motion for {row['id']}")
        identifier = int(row["id"])
        stars.append([identifier, ra, dec, magnitude, bv, pm_ra, pm_dec, *linear_rgb(bv)])
        hip = int(row["hip"]) if row["hip"] else None
        if hip in REFERENCE_HIPS:
            reference_stars[row["proper"] or f"HIP {hip}"] = {
                "hygId": identifier, "hip": hip, "constellation": row["con"],
                "bayerFlamsteed": row["bf"],
            }
    stars.sort(key=lambda row: row[0])
    if len(stars) != 8920 or len({row[0] for row in stars}) != len(stars):
        raise ValueError("Unexpected subset count or repeated HYG IDs")
    return {"metadata": {
        "formatVersion": 1, "catalog": "HYG v4.1", "creator": "Astronexus",
        "sourceCommit": COMMIT, "sourcePath": SOURCE_PATH, "sourceUrl": SOURCE_URL,
        "sourceSha256": SOURCE_SHA256, "sourceBytes": SOURCE_BYTES,
        "license": "CC-BY-SA-4.0", "licenseUrl": REFERENCES["license"],
        "modifications": "Excluded Sun; selected V magnitude <= 6.5; retained J2000 coordinates and proper motions; added estimated, unit-luminance linear-sRGB colours.",
        "magnitudeLimit": MAGNITUDE_LIMIT, "starCount": len(stars), "epochJulianYear": 2000.0,
        "equinoxJulianYear": 2000.0, "fields": FIELDS,
        "properMotionConvention": "pmRA is mu_alpha*cos(delta), in milliarcseconds per Julian year; pmDec is mu_delta, in the same units.",
        "missingProperMotion": {"ra": missing_pm_ra, "dec": missing_pm_dec},
        "missingColourCount": missing_colour,
        "colourModel": "Ballesteros 2012 Eq14 B-V temperature approximation; Planck spectral integration 360-830nm/5nm with Wyman et al. 2013 Eq4 CIE1931 fits; W3C XYZ-to-linear-sRGB matrix; clamp negative channels; normalize to unit luminance. Missing B-V is neutral linear RGB 1,1,1. No gamma encoding; HDR channels may exceed 1.",
        "fluxModel": "Use relative visual flux 10^(-0.4*visualMagnitude); RGB colours have unit linear luminance so colour does not alter magnitude ordering.",
        "referenceStars": reference_stars, "references": REFERENCES,
    }, "stars": stars}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Pinned source CSV; otherwise download the verified pinned revision")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "src/belle/data/nakedEyeStars.json")
    args = parser.parse_args()
    if args.source:
        source = args.source.read_bytes()
    else:
        with urllib.request.urlopen(SOURCE_URL, timeout=60) as response:
            source = response.read()
    catalog = build(source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    data = (json.dumps(catalog, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")
    args.output.write_bytes(data)
    print(json.dumps({"output": str(args.output), "stars": len(catalog["stars"]), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "missingColour": catalog["metadata"]["missingColourCount"], "missingProperMotion": catalog["metadata"]["missingProperMotion"]}, indent=2))


if __name__ == "__main__":
    main()
