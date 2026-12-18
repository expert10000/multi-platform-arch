FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY apps/backends/aspnet-core/ ./
RUN dotnet publish DzoneAspNetCoreBackend.csproj -c Release -o /out
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out/ ./
COPY contracts/ contracts/
COPY apps/hosts/ apps/hosts/
ENV ASPNETCORE_URLS=http://0.0.0.0:3300 DZONE_STORAGE_MODE=shared DZONE_SHARED_SQLITE_PATH=/data/platform.sqlite DZONE_FILE_STORAGE_PATH=/data/aspnet-files
USER 1000:1000
EXPOSE 3300
ENTRYPOINT ["dotnet","DzoneAspNetCoreBackend.dll"]
