import pandas as pd


def prepare_light_dataset():
    print("Fetching sample Jigsaw dataset from GitHub repository...")
    url = "https://raw.githubusercontent.com/t-davidson/hate-speech-and-offensive-language/master/data/labeled_data.csv"

    # Download dataset
    df = pd.read_csv(url)

    # Rename columns to match standard toxicity schema
    # class: 0 - hate speech, 1 - offensive language, 2 - neither
    df["toxic"] = df["class"].apply(lambda x: 1 if x in [0, 1] else 0)
    df = df.rename(columns={"tweet": "comment_text"})
    df = df[["comment_text", "toxic"]].dropna()

    # Take a light sample of 3000 rows
    df_sample = df.sample(n=min(3000, len(df)), random_state=42)

    # Save locally as CSV
    df_sample.to_csv("jigsaw_sample.csv", index=False)
    print(
        f"Dataset successfully created and saved as 'jigsaw_sample.csv' with {len(df_sample)} samples!"
    )


if __name__ == "__main__":
    prepare_light_dataset()