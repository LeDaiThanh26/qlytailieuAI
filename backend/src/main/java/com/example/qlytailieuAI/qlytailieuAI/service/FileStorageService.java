package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Value;
import jakarta.annotation.PostConstruct;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

@Service
public class FileStorageService {

    // Giới hạn raw của gói Free Cloudinary là 10 MB (gói trả phí cao hơn thì tăng biến này)
    private static final long CLOUD_MAX_BYTES_DEFAULT = 10L * 1024 * 1024;

    @Value("${file.upload-dir:uploads}")
    private String uploadDir;

    @Value("${storage.type:local}")
    private String storageType;

    @Value("${cloudinary.cloud-name:}")
    private String cloudName;

    @Value("${cloudinary.api-key:}")
    private String cloudApiKey;

    @Value("${cloudinary.api-secret:}")
    private String cloudApiSecret;

    @Value("${cloudinary.folder:docai}")
    private String cloudFolder;

    @Value("${cloudinary.max-bytes:" + CLOUD_MAX_BYTES_DEFAULT + "}")
    private long cloudMaxBytes;

    private CloudinaryClient cloud;

    @PostConstruct
    void initStorage() {
        if (!"cloudinary".equalsIgnoreCase(storageType)) {
            return;
        }
        if (cloudName.isBlank() || cloudApiKey.isBlank() || cloudApiSecret.isBlank()) {
            throw new IllegalStateException(
                    "STORAGE_TYPE=cloudinary nhưng thiếu CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET");
        }
        cloud = new CloudinaryClient(cloudName, cloudApiKey, cloudApiSecret, cloudFolder);
    }

    /** Lấy tên file thuần (uuid.ext) từ storagePath, kể cả đường dẫn cũ có thư mục. */
    private static String baseName(String storagePath) {
        return Paths.get(storagePath.replace('\\', '/')).getFileName().toString();
    }

    public String storeFile(MultipartFile file) {

        if (cloud != null) {
            return storeToCloud(file);
        }

        try {
            Path uploadPath = Paths.get(uploadDir)
                    .toAbsolutePath()
                    .normalize();

            Files.createDirectories(uploadPath);

            String extension = StringUtils.getFilenameExtension(
                    file.getOriginalFilename()
            );

            String storedFilename = UUID.randomUUID()
                    + (extension != null ? "." + extension : "");

            Path targetPath = uploadPath.resolve(storedFilename)
                    .normalize();

            if (!targetPath.startsWith(uploadPath)) {
                throw new AppException(ErrorCode.INVALID_FILE);
            }

            Files.copy(
                    file.getInputStream(),
                    targetPath,
                    StandardCopyOption.REPLACE_EXISTING
            );

            // Chỉ trả về tên file (không phải đường dẫn tuyệt đối)
            // để AI-service trong Docker có thể tìm thấy qua UPLOAD_DIR
            return storedFilename;

        } catch (IOException e) {
            throw new AppException(ErrorCode.FILE_UPLOAD_FAILED);
        }
    }

    private String storeToCloud(MultipartFile file) {
        if (file.getSize() > cloudMaxBytes) {
            throw new AppException(ErrorCode.FILE_TOO_LARGE);
        }
        String extension = StringUtils.getFilenameExtension(file.getOriginalFilename());
        String storedFilename = UUID.randomUUID() + (extension != null ? "." + extension : "");
        try {
            cloud.upload(file.getBytes(), storedFilename);
            return storedFilename;
        } catch (IOException e) {
            throw new AppException(ErrorCode.FILE_UPLOAD_FAILED);
        }
    }

    public Resource loadFile(String storagePath) {

        if (cloud != null) {
            try {
                return new ByteArrayResource(cloud.download(baseName(storagePath)));
            } catch (NoSuchFileException e) {
                // File cũ chưa chuyển lên Cloudinary: thử đọc từ thư mục uploads bên dưới
            } catch (IOException e) {
                throw new AppException(ErrorCode.FILE_NOT_EXISTED);
            }
        }

        try {
            Path filePath;

            // storagePath có thể là: chỉ filename (uuid.ext) hoặc đường dẫn tuyệt đối cũ
            if (storagePath.contains("/") || storagePath.contains("\\")) {
                // Đường dẫn cũ có thể chứa thư mục → thử trực tiếp trước
                filePath = Paths.get(storagePath).toAbsolutePath().normalize();
                if (!filePath.toFile().exists()) {
                    // Fallback: lấy chỉ filename và ghép với uploadDir
                    String filename = Paths.get(storagePath).getFileName().toString();
                    filePath = Paths.get(uploadDir).toAbsolutePath().normalize().resolve(filename);
                }
            } else {
                // Chỉ là filename → ghép với uploadDir
                filePath = Paths.get(uploadDir).toAbsolutePath().normalize().resolve(storagePath);
            }

            Resource resource = new UrlResource(filePath.toUri());

            if (!resource.exists() || !resource.isReadable()) {
                throw new AppException(ErrorCode.FILE_NOT_EXISTED);
            }

            return resource;

        } catch (IOException e) {
            throw new AppException(ErrorCode.FILE_NOT_EXISTED);
        }
    }

    public String calculateSHA256(MultipartFile file) {

        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");

            try (InputStream inputStream = file.getInputStream()) {

                byte[] buffer = new byte[8192];
                int bytesRead;

                while ((bytesRead = inputStream.read(buffer)) != -1) {
                    digest.update(buffer, 0, bytesRead);
                }
            }

            return HexFormat.of().formatHex(digest.digest());

        } catch (IOException | NoSuchAlgorithmException e) {
            throw new AppException(ErrorCode.FILE_PROCESSING_FAILED);
        }
    }

    public void deleteFile(String storagePath) {
        if (storagePath == null || storagePath.isBlank()) {
            return;
        }
        if (cloud != null) {
            try {
                cloud.delete(baseName(storagePath));
            } catch (IOException e) {
                throw new AppException(ErrorCode.FILE_DELETE_FAILED);
            }
        }
        try {
            Path filePath;
            if (storagePath.contains("/") || storagePath.contains("\\")) {
                filePath = Paths.get(storagePath).toAbsolutePath().normalize();
                if (!Files.exists(filePath)) {
                    String filename = Paths.get(storagePath).getFileName().toString();
                    filePath = Paths.get(uploadDir).toAbsolutePath().normalize().resolve(filename);
                }
            } else {
                filePath = Paths.get(uploadDir).toAbsolutePath().normalize().resolve(storagePath);
            }
            Files.deleteIfExists(filePath);
        } catch (IOException e) {
            throw new AppException(ErrorCode.FILE_DELETE_FAILED);
        }
    }
}