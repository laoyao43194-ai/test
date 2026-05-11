from setuptools import setup, find_packages

setup(
    name="lobster_vision",
    version="0.1.0",
    packages=find_packages(exclude=["tests*", "mobile*"]),
    python_requires=">=3.9",
    install_requires=["numpy>=1.24"],
    extras_require={
        "cv": ["opencv-python>=4.8"],
        "dev": ["pytest>=7.0"],
    },
)
