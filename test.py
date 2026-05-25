import hashlib

def sha256_hash(data):
    """Returns the SHA-256 hash of the given data."""
    sha256 = hashlib.sha256()
    sha256.update(data.encode('utf-8'))
    return sha256.hexdigest()
if __name__ == "__main__":
    data = "Hello, World!"
    hash_result = sha256_hash(data)
    print(f"SHA-256 hash of '{data}': {hash_result}")