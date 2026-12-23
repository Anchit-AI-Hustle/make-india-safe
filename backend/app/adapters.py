"""Multi-sensor ingestion adapter registry for physical hardware integrations.

All adapters return explicit awaiting_authorized_credentials status until
authorized NHAI, Smart City, airport, border, thermal, or ETD endpoints are configured.
"""

from typing import Dict, List


SENSOR_ADAPTER_SPECS: List[Dict[str, object]] = [
    {
        "adapter_id": "rtsp_onvif_rgb",
        "name": "NHAI / Smart City RTSP & ONVIF RGB Camera Adapter",
        "sensor_type": "rgb_cctv",
        "status": "awaiting_authorized_credentials",
        "capabilities": [
            "Road crash & near-miss cue detection",
            "Wrong-way motion vector detection",
            "Crowd surge optical-flow estimation",
            "Fire / smoke HSV + plume analysis",
            "Unattended static object dwell tracking",
        ],
        "physical_limits": [
            "Cannot perform X-ray / material density scanning",
            "Cannot detect explosive chemical traces",
            "Cannot perform reliable distant street lip-reading",
        ],
        "required_env_vars": ["MIS_RTSP_GATEWAY_URL", "MIS_RTSP_AUTH_TOKEN"],
    },
    {
        "adapter_id": "dual_energy_xray_mmw",
        "name": "Checkpoint Dual-Energy X-Ray & Millimeter-Wave Adapter",
        "sensor_type": "xray_mmw",
        "status": "awaiting_authorized_credentials",
        "capabilities": [
            "Ingests dual-energy attenuation image tensors from physical portals",
            "Routes weapon/contraband silhouette cues to officer verification queue",
        ],
        "physical_limits": ["Requires dedicated physical scanner hardware at checkpoint bays"],
        "required_env_vars": ["MIS_XRAY_WEBHOOK_SECRET", "MIS_XRAY_SITE_ID"],
    },
    {
        "adapter_id": "lwir_thermal",
        "name": "LWIR Thermal Camera Perimeter & Fire Adapter",
        "sensor_type": "thermal_lwir",
        "status": "awaiting_authorized_credentials",
        "capabilities": [
            "Thermal hotspot anomaly ingestion for fire and substation monitoring",
            "Low-light perimeter crossing signal ingestion",
        ],
        "physical_limits": ["Requires LWIR thermal optics; standard RGB cameras do not measure radiant heat"],
        "required_env_vars": ["MIS_THERMAL_STREAM_URL", "MIS_THERMAL_API_KEY"],
    },
    {
        "adapter_id": "acoustic_distress",
        "name": "Authorized Acoustic Gunshot / Distress Array Adapter",
        "sensor_type": "acoustic_distress",
        "status": "awaiting_authorized_credentials",
        "capabilities": [
            "Ingests impulse/SPL event metadata from licensed acoustic arrays",
            "Triggers mandatory human operator verification before dispatch",
        ],
        "physical_limits": ["Stores event signatures only; no continuous ambient speech recording"],
        "required_env_vars": ["MIS_ACOUSTIC_ENDPOINT", "MIS_ACOUSTIC_TOKEN"],
    },
    {
        "adapter_id": "etd_trace",
        "name": "Explosive Trace Detection (ETD) Escalation Adapter",
        "sensor_type": "etd_trace",
        "status": "awaiting_authorized_credentials",
        "capabilities": [
            "Ingests physical swab ETD alarm packets from rail/airport/toll checkpoints",
            "Correlates unattended-object cues with human Bomb Disposal escalation",
        ],
        "physical_limits": ["Requires physical chemical trace analyzer hardware"],
        "required_env_vars": ["MIS_ETD_GATEWAY_URL", "MIS_ETD_CERT_PATH"],
    },
]


def get_adapter_specs() -> List[Dict[str, object]]:
    return SENSOR_ADAPTER_SPECS
