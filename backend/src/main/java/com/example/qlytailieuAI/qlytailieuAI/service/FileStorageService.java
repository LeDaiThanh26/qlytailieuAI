package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.NoSuchFileException;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

@Slf4j
@Service
public class FileStorageService {

    // Giới hạn raw của gói Free Cloudinary là 10 MB (gói trả phí cao hơn thì tăng biến này)
    private static final long CLOUD_MAX_BYTES_DEFAULT = 10L * 1024 * 1024;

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
        if (cloudName.isBlank() || cloudApiKey.isBlank() || cloudApiSecret.isBlank()) {
            throw new IllegalStateException(
                    "Thiếu cấu hình Cloudinary: CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET");
        }
        cloud = new CloudinaryClient(cloudName, cloudApiKey, cloudApiSecret, cloudFolder);
    }

    /** Lấy tên file thuần (uuid.ext) từ storagePath, kể cả đường dẫn cũ có thư mục. */
    private static String baseName(String storagePath) {
        return Paths.get(storagePath.replace('\\', '/')).getFileName().toString();
    }

    public String storeFile(MultipartFile file) {
        if (file.getSize() > cloudMaxBytes) {
            throw new AppException(ErrorCode.FILE_TOO_LARGE);
        }
        String extension = StringUtils.getFilenameExtension(file.getOriginalFilename());
        String storedFilename = UUID.randomUUID() + (extension != null ? "." + extension : "");
        try {
            cloud.upload(file.getBytes(), storedFilename);
            return storedFilename;
        } catch (IOException e) {
            log.error("Upload file '{}' lên Cloudinary thất bại: {}", storedFilename, e.getMessage(), e);
            throw new AppException(ErrorCode.FILE_UPLOAD_FAILED);
        }
    }

    public Resource loadFile(String storagePath) {
        try {
            return new ByteArrayResource(cloud.download(baseName(storagePath)));
        } catch (NoSuchFileException e) {
            log.warn("Không tìm thấy file '{}' trên Cloudinary", storagePath);
            throw new AppException(ErrorCode.FILE_NOT_EXISTED);
        } catch (IOException e) {
            log.error("Tải file '{}' từ Cloudinary thất bại: {}", storagePath, e.getMessage(), e);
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
        try {
            cloud.delete(baseName(storagePath));
        } catch (IOException e) {
            log.error("Xoá file '{}' trên Cloudinary thất bại: {}", storagePath, e.getMessage(), e);
            throw new AppException(ErrorCode.FILE_DELETE_FAILED);
        }
    }
}
